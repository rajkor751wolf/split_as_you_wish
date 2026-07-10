import { Router }      from 'express';
import { createClient } from '@supabase/supabase-js';
import { authenticate } from '../middleware/auth.js';
import { calculateExpenseSplits } from '../utils/splitCalculator.js';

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
                           <strong>₹${Number(expense.total_amount).toFixed(2)}</strong>
                           for <em>${expense.description}</em>.</p>
                        <p>Your share: <strong>₹${Number(split.amount).toFixed(2)}</strong></p>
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

// ── GET /api/expenses/personal ────────────────────────────────
// List 1-on-1 expenses (where group_id is null)
router.get('/personal', authenticate, async (req, res, next) => {
    try {
        const { page = 1, limit = 20 } = req.query;
        const from = (Number(page) - 1) * Number(limit);
        const to   = from + Number(limit) - 1;

        const { data: splitsData, error: sErr } = await supabase
            .from('expense_splits')
            .select('expense_id')
            .eq('user_id', req.user.id);
        
        if (sErr) throw sErr;
        const expenseIds = splitsData.map(s => s.expense_id);

        const { data, error, count } = await supabase
            .from('expenses')
            .select(`
                *,
                expense_splits(*, profiles(id, full_name, email, avatar_url)),
                profiles!expenses_paid_by_fkey(id, full_name, email, avatar_url)
            `, { count: 'exact' })
            .is('group_id', null)
            .in('id', expenseIds)
            .order('expense_date', { ascending: false })
            .order('created_at',   { ascending: false })
            .range(from, to);

        if (error) throw error;

        res.json({ expenses: data, total: count, page: Number(page), limit: Number(limit) });
    } catch (err) {
        next(err);
    }
});

// ── GET /api/expenses?group_id=... ────────────────────────────
// List expenses for a group (paginated)
router.get('/', authenticate, async (req, res, next) => {
    try {
        const { group_id, page = 1, limit = 20 } = req.query;
        if (!group_id) return res.status(400).json({ error: 'group_id query param is required (or use /personal)' });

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
            splits,          // [{ user_id, amount?, percentage?, shares? }]
        } = req.body;

        if (!description || !total_amount || !paid_by) {
            return res.status(400).json({ error: 'Missing required fields: description, total_amount, paid_by' });
        }

        let members = [];
        let participants = [];

        if (group_id) {
            // Verify membership
            const { data: member } = await supabase
                .from('group_members')
                .select('role')
                .eq('group_id', group_id)
                .eq('user_id', req.user.id)
                .maybeSingle();

            if (!member) return res.status(403).json({ error: 'Access denied' });

            // Fetch members for validation and email
            const { data: membersData } = await supabase
                .from('group_members')
                .select('user_id, profiles(id, full_name, email)')
                .eq('group_id', group_id);

            members = membersData.map(m => m.profiles);
            participants = members.map(m => m.id);
        } else {
            // 1-on-1 expense
            if (!splits || splits.length === 0) {
                return res.status(400).json({ error: 'Splits are required for 1-on-1 expenses' });
            }
            // Ensure current user is part of the split or is the payer
            const involved = splits.map(s => s.user_id);
            if (!involved.includes(req.user.id) && paid_by !== req.user.id) {
                return res.status(403).json({ error: 'You must be involved in the 1-on-1 expense' });
            }
            
            participants = involved;
            
            // Fetch profiles for emails
            const { data: profiles } = await supabase
                .from('profiles')
                .select('id, full_name, email')
                .in('id', [...new Set([...participants, paid_by])]);
            members = profiles || [];
        }

        // Build splits array using the engine
        let computedSplits;
        try {
            computedSplits = calculateExpenseSplits(total_amount, split_type, participants, splits);
        } catch (calcError) {
            return res.status(400).json({ error: calcError.message });
        }

        // Insert expense
        const { data: expense, error: eErr } = await supabase
            .from('expenses')
            .insert({
                group_id:      group_id || null,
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

        // Log Activity
        await supabase.from('activities').insert({
            group_id: group_id || null,
            expense_id: expense.id,
            user_id: req.user.id,
            action: 'added_expense',
            details: `Added ${description}`,
        });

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
            .select('created_by, group_id, description')
            .eq('id', id)
            .maybeSingle();

        if (!expense) return res.status(404).json({ error: 'Expense not found' });

        let canEdit = expense.created_by === req.user.id;
        
        if (expense.group_id) {
            const { data: member } = await supabase
                .from('group_members')
                .select('role')
                .eq('group_id', expense.group_id)
                .eq('user_id', req.user.id)
                .maybeSingle();
            if (member?.role === 'admin') canEdit = true;
        }

        if (!canEdit) return res.status(403).json({ error: 'Insufficient permissions' });

        const { data: updated, error } = await supabase
            .from('expenses')
            .update({ description, category, notes, expense_date })
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;

        // Log Activity
        await supabase.from('activities').insert({
            group_id: expense.group_id || null,
            expense_id: id,
            user_id: req.user.id,
            action: 'updated_expense',
            details: `Updated ${description || expense.description}`,
        });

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
            .select('description, created_by, group_id')
            .eq('id', id)
            .maybeSingle();

        if (!expense) return res.status(404).json({ error: 'Expense not found' });

        let canDelete = expense.created_by === req.user.id;
        
        if (expense.group_id) {
            const { data: member } = await supabase
                .from('group_members')
                .select('role')
                .eq('group_id', expense.group_id)
                .eq('user_id', req.user.id)
                .maybeSingle();
            if (member?.role === 'admin') canDelete = true;
        }

        if (!canDelete) return res.status(403).json({ error: 'Insufficient permissions' });

        const { error } = await supabase.from('expenses').delete().eq('id', id);
        if (error) throw error;

        // Log Activity (without expense_id since it cascades, but we still log it)
        await supabase.from('activities').insert({
            group_id: expense.group_id || null,
            user_id: req.user.id,
            action: 'deleted_expense',
            details: `Deleted ${expense.description}`,
        });

        res.json({ message: 'Expense deleted successfully' });
    } catch (err) {
        next(err);
    }
});

export default router;
