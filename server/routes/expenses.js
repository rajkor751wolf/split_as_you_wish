import { Router }      from 'express';
import { createClient } from '@supabase/supabase-js';
import { authenticate } from '../middleware/auth.js';
import { validateSplitTotal, validatePercentages } from '../utils/splitCalculator.js';

const router   = Router();
const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } }
);

// ── Email helper ──────────────────────────────────────────────
async function sendExpenseNotification(expense, splits, members, actionType) {
    if (!process.env.RESEND_API_KEY) return;

    try {
        const { Resend } = await import('resend');
        const resend = new Resend(process.env.RESEND_API_KEY);
        const memberMap = Object.fromEntries(members.map(m => [m.id, m]));
        const payer = memberMap[expense.paid_by];

        for (const split of splits) {
            if (split.user_id === expense.paid_by) continue; // skip payer
            const member = memberMap[split.user_id];
            if (!member?.email) continue;

            await resend.emails.send({
                from:    'Splitwise Clone <notifications@yourdomain.com>',
                to:      member.email,
                subject: `${actionType === 'added' ? '💸 New' : '✏️ Updated'} expense: ${expense.description}`,
                html: `
                    <div style="font-family: Inter, sans-serif; max-width: 500px; margin: auto;">
                        <h2 style="color: #5b21b6;">${actionType === 'added' ? 'New Expense Added' : 'Expense Updated'}</h2>
                        <p><strong>${payer?.full_name ?? 'Someone'}</strong> paid 
                           <strong>$${Number(expense.total_amount).toFixed(2)}</strong>
                           for <em>${expense.description}</em>.</p>
                        <p>Your share: <strong>$${Number(split.amount).toFixed(2)}</strong></p>
                        <hr/>
                        <p style="color:#6b7280; font-size:0.85rem;">
                            Log in to Splitwise Clone to view and settle up.
                        </p>
                    </div>
                `,
            });
        }
    } catch (err) {
        console.error('[Email] Failed to send notification:', err.message);
    }
}

// ── GET /api/expenses?group_id=... ────────────────────────────
// List expenses for a group (paginated)
router.get('/', authenticate, async (req, res, next) => {
    try {
        const { group_id, page = 1, limit = 20 } = req.query;
        if (!group_id) return res.status(400).json({ error: 'group_id query param is required' });

        // Verify membership
        const { data: member } = await supabase
            .from('group_members')
            .select('role')
            .eq('group_id', group_id)
            .eq('user_id', req.user.id)
            .maybeSingle();

        if (!member) return res.status(403).json({ error: 'Access denied' });

        const from = (Number(page) - 1) * Number(limit);
        const to   = from + Number(limit) - 1;

        const { data, error, count } = await supabase
            .from('expenses')
            .select(`
                *,
                expense_splits(*,  profiles(id, full_name, email, avatar_url)),
                profiles!expenses_paid_by_fkey(id, full_name, email, avatar_url)
            `, { count: 'exact' })
            .eq('group_id', group_id)
            .order('expense_date', { ascending: false })
            .order('created_at',   { ascending: false })
            .range(from, to);

        if (error) throw error;

        res.json({ expenses: data, total: count, page: Number(page), limit: Number(limit) });
    } catch (err) {
        next(err);
    }
});

// ── POST /api/expenses ────────────────────────────────────────
// Create a new expense with splits
router.post('/', authenticate, async (req, res, next) => {
    try {
        const {
            group_id,
            description,
            total_amount,
            currency     = 'USD',
            category     = 'general',
            split_type   = 'equal',
            paid_by,
            expense_date,
            notes,
            splits,          // [{ user_id, amount?, percentage? }]
        } = req.body;

        if (!group_id || !description || !total_amount || !paid_by) {
            return res.status(400).json({ error: 'Missing required fields: group_id, description, total_amount, paid_by' });
        }

        // Verify membership
        const { data: member } = await supabase
            .from('group_members')
            .select('role')
            .eq('group_id', group_id)
            .eq('user_id', req.user.id)
            .maybeSingle();

        if (!member) return res.status(403).json({ error: 'Access denied' });

        // Fetch members for validation
        const { data: membersData } = await supabase
            .from('group_members')
            .select('user_id, profiles(id, full_name, email)')
            .eq('group_id', group_id);

        const members = membersData.map(m => m.profiles);

        // Build splits array
        let computedSplits = [];

        if (split_type === 'equal') {
            const share = Math.round((Number(total_amount) / (splits?.length || members.length)) * 100) / 100;
            const participants = splits?.length ? splits.map(s => s.user_id) : members.map(m => m.id);
            computedSplits = participants.map((uid, i) => {
                // Last person gets any rounding remainder
                const isLast = i === participants.length - 1;
                const others = participants.slice(0, -1).reduce((a) => a + share, 0);
                return {
                    user_id: uid,
                    amount:  isLast ? Math.round((Number(total_amount) - others) * 100) / 100 : share,
                };
            });
        } else if (split_type === 'exact') {
            if (!splits?.length) return res.status(400).json({ error: 'Exact splits must be provided' });
            if (!validateSplitTotal(Number(total_amount), splits)) {
                return res.status(400).json({ error: 'Split amounts do not sum to the total expense amount' });
            }
            computedSplits = splits.map(s => ({ user_id: s.user_id, amount: Number(s.amount) }));
        } else if (split_type === 'percentage') {
            if (!splits?.length) return res.status(400).json({ error: 'Percentage splits must be provided' });
            if (!validatePercentages(splits)) {
                return res.status(400).json({ error: 'Percentages do not sum to 100%' });
            }
            computedSplits = splits.map(s => ({
                user_id:    s.user_id,
                amount:     Math.round(Number(total_amount) * Number(s.percentage) / 100 * 100) / 100,
                percentage: Number(s.percentage),
            }));
        } else {
            return res.status(400).json({ error: 'Invalid split_type – use equal, exact, or percentage' });
        }

        // Insert expense
        const { data: expense, error: eErr } = await supabase
            .from('expenses')
            .insert({
                group_id,
                description,
                total_amount:  Number(total_amount),
                currency,
                category,
                split_type,
                paid_by,
                expense_date:  expense_date || new Date().toISOString().split('T')[0],
                notes,
                created_by:    req.user.id,
            })
            .select()
            .single();

        if (eErr) throw eErr;

        // Insert splits
        const splitsToInsert = computedSplits.map(s => ({
            expense_id: expense.id,
            user_id:    s.user_id,
            amount:     s.amount,
            percentage: s.percentage ?? null,
        }));

        const { error: sErr } = await supabase
            .from('expense_splits')
            .insert(splitsToInsert);

        if (sErr) throw sErr;

        // Send email notifications in background
        sendExpenseNotification(expense, computedSplits, members, 'added');

        // Return expense with splits
        const { data: fullExpense } = await supabase
            .from('expenses')
            .select(`
                *,
                expense_splits(*, profiles(id, full_name, email, avatar_url)),
                profiles!expenses_paid_by_fkey(id, full_name, email, avatar_url)
            `)
            .eq('id', expense.id)
            .single();

        res.status(201).json(fullExpense);
    } catch (err) {
        next(err);
    }
});

// ── PATCH /api/expenses/:id ───────────────────────────────────
// Update expense description, amount, category, notes
router.patch('/:id', authenticate, async (req, res, next) => {
    try {
        const { id } = req.params;
        const { description, category, notes, expense_date } = req.body;

        // Fetch expense to verify permission
        const { data: expense } = await supabase
            .from('expenses')
            .select('created_by, group_id')
            .eq('id', id)
            .maybeSingle();

        if (!expense) return res.status(404).json({ error: 'Expense not found' });

        const { data: member } = await supabase
            .from('group_members')
            .select('role')
            .eq('group_id', expense.group_id)
            .eq('user_id', req.user.id)
            .maybeSingle();

        const canEdit = expense.created_by === req.user.id || member?.role === 'admin';
        if (!canEdit) return res.status(403).json({ error: 'Insufficient permissions' });

        const { data: updated, error } = await supabase
            .from('expenses')
            .update({ description, category, notes, expense_date })
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;

        res.json(updated);
    } catch (err) {
        next(err);
    }
});

// ── DELETE /api/expenses/:id ──────────────────────────────────
// Delete an expense and its splits (cascades via DB)
router.delete('/:id', authenticate, async (req, res, next) => {
    try {
        const { id } = req.params;

        const { data: expense } = await supabase
            .from('expenses')
            .select('created_by, group_id')
            .eq('id', id)
            .maybeSingle();

        if (!expense) return res.status(404).json({ error: 'Expense not found' });

        const { data: member } = await supabase
            .from('group_members')
            .select('role')
            .eq('group_id', expense.group_id)
            .eq('user_id', req.user.id)
            .maybeSingle();

        const canDelete = expense.created_by === req.user.id || member?.role === 'admin';
        if (!canDelete) return res.status(403).json({ error: 'Insufficient permissions' });

        const { error } = await supabase.from('expenses').delete().eq('id', id);
        if (error) throw error;

        res.json({ message: 'Expense deleted successfully' });
    } catch (err) {
        next(err);
    }
});

export default router;
