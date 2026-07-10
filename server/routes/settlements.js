import { Router }      from 'express';
import { createClient } from '@supabase/supabase-js';
import { authenticate } from '../middleware/auth.js';

const router   = Router();
const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } }
);

// ── GET /api/settlements/personal ─────────────────────────────
// List 1-on-1 settlements (where group_id is null)
router.get('/personal', authenticate, async (req, res, next) => {
    try {
        const { data, error } = await supabase
            .from('settlements')
            .select(`
                *,
                payer:profiles!settlements_payer_id_fkey(id, full_name, email, avatar_url),
                payee:profiles!settlements_payee_id_fkey(id, full_name, email, avatar_url)
            `)
            .is('group_id', null)
            .or(`payer_id.eq.${req.user.id},payee_id.eq.${req.user.id}`)
            .order('settled_at', { ascending: false });

        if (error) throw error;

        res.json(data);
    } catch (err) {
        next(err);
    }
});

// ── GET /api/settlements?group_id=... ─────────────────────────
// List settlements for a group
router.get('/', authenticate, async (req, res, next) => {
    try {
        const { group_id } = req.query;
        if (!group_id) return res.status(400).json({ error: 'group_id query param is required (or use /personal)' });

        // Verify membership
        const { data: member } = await supabase
            .from('group_members')
            .select('role')
            .eq('group_id', group_id)
            .eq('user_id', req.user.id)
            .maybeSingle();

        if (!member) return res.status(403).json({ error: 'Access denied' });

        const { data, error } = await supabase
            .from('settlements')
            .select(`
                *,
                payer:profiles!settlements_payer_id_fkey(id, full_name, email, avatar_url),
                payee:profiles!settlements_payee_id_fkey(id, full_name, email, avatar_url)
            `)
            .eq('group_id', group_id)
            .order('settled_at', { ascending: false });

        if (error) throw error;

        res.json(data);
    } catch (err) {
        next(err);
    }
});

// ── POST /api/settlements ─────────────────────────────────────
// Record a new settlement payment
router.post('/', authenticate, async (req, res, next) => {
    try {
        const { group_id, payee_id, amount, currency = 'USD', notes } = req.body;

        if (!payee_id || !amount) {
            return res.status(400).json({ error: 'Missing required fields: payee_id, amount' });
        }

        if (payee_id === req.user.id) {
            return res.status(400).json({ error: 'Cannot settle with yourself' });
        }

        if (group_id) {
            // Verify both users are group members
            const { data: members } = await supabase
                .from('group_members')
                .select('user_id')
                .eq('group_id', group_id)
                .in('user_id', [req.user.id, payee_id]);

            if (!members || members.length < 2) {
                return res.status(400).json({ error: 'Both payer and payee must be members of the group' });
            }
        }

        const { data: settlement, error } = await supabase
            .from('settlements')
            .insert({
                group_id:   group_id || null,
                payer_id:   req.user.id,
                payee_id,
                amount:     Number(amount),
                currency,
                notes,
                created_by: req.user.id,
            })
            .select(`
                *,
                payer:profiles!settlements_payer_id_fkey(id, full_name, email, avatar_url),
                payee:profiles!settlements_payee_id_fkey(id, full_name, email, avatar_url)
            `)
            .single();

        if (error) throw error;

        // Log Activity
        await supabase.from('activities').insert({
            group_id: group_id || null,
            settlement_id: settlement.id,
            user_id: req.user.id,
            action: 'settled',
            details: `Settled ${amount} ${currency}`,
        });

        res.status(201).json(settlement);
    } catch (err) {
        next(err);
    }
});

// ── DELETE /api/settlements/:id ───────────────────────────────
// Remove a settlement (creator or group admin)
router.delete('/:id', authenticate, async (req, res, next) => {
    try {
        const { id } = req.params;

        const { data: settlement } = await supabase
            .from('settlements')
            .select('created_by, group_id, amount, currency')
            .eq('id', id)
            .maybeSingle();

        if (!settlement) return res.status(404).json({ error: 'Settlement not found' });

        let canDelete = settlement.created_by === req.user.id;
        
        if (settlement.group_id) {
            const { data: member } = await supabase
                .from('group_members')
                .select('role')
                .eq('group_id', settlement.group_id)
                .eq('user_id', req.user.id)
                .maybeSingle();
            
            if (member?.role === 'admin') canDelete = true;
        }

        if (!canDelete) return res.status(403).json({ error: 'Insufficient permissions' });

        const { error } = await supabase.from('settlements').delete().eq('id', id);
        if (error) throw error;

        // Log Activity
        await supabase.from('activities').insert({
            group_id: settlement.group_id || null,
            user_id: req.user.id,
            action: 'deleted_settlement',
            details: `Deleted settlement of ${settlement.amount} ${settlement.currency}`,
        });

        res.json({ message: 'Settlement deleted successfully' });
    } catch (err) {
        next(err);
    }
});

export default router;
