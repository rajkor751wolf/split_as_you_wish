import { Router }      from 'express';
import { createClient } from '@supabase/supabase-js';
import { authenticate } from '../middleware/auth.js';

const router   = Router();
const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } }
);

// ── GET /api/settlements?group_id=... ─────────────────────────
// List settlements for a group
router.get('/', authenticate, async (req, res, next) => {
    try {
        const { group_id } = req.query;
        if (!group_id) return res.status(400).json({ error: 'group_id is required' });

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

        if (!group_id || !payee_id || !amount) {
            return res.status(400).json({ error: 'Missing required fields: group_id, payee_id, amount' });
        }

        if (payee_id === req.user.id) {
            return res.status(400).json({ error: 'Cannot settle with yourself' });
        }

        // Verify both users are group members
        const { data: members } = await supabase
            .from('group_members')
            .select('user_id')
            .eq('group_id', group_id)
            .in('user_id', [req.user.id, payee_id]);

        if (!members || members.length < 2) {
            return res.status(400).json({ error: 'Both payer and payee must be members of the group' });
        }

        const { data: settlement, error } = await supabase
            .from('settlements')
            .insert({
                group_id,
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
            .select('created_by, group_id')
            .eq('id', id)
            .maybeSingle();

        if (!settlement) return res.status(404).json({ error: 'Settlement not found' });

        const { data: member } = await supabase
            .from('group_members')
            .select('role')
            .eq('group_id', settlement.group_id)
            .eq('user_id', req.user.id)
            .maybeSingle();

        const canDelete = settlement.created_by === req.user.id || member?.role === 'admin';
        if (!canDelete) return res.status(403).json({ error: 'Insufficient permissions' });

        const { error } = await supabase.from('settlements').delete().eq('id', id);
        if (error) throw error;

        res.json({ message: 'Settlement deleted successfully' });
    } catch (err) {
        next(err);
    }
});

export default router;
