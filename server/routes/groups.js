import { Router }       from 'express';
import { createClient }  from '@supabase/supabase-js';
import { authenticate }  from '../middleware/auth.js';
import { calculateBalances, simplifyDebts } from '../utils/splitCalculator.js';

const router   = Router();
const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } }
);

// ── GET /api/groups ───────────────────────────────────────────
// List all groups the authenticated user belongs to
router.get('/', authenticate, async (req, res, next) => {
    try {
        const { data, error } = await supabase
            .from('group_members')
            .select('group_id, role, joined_at, groups(*)')
            .eq('user_id', req.user.id);

        if (error) throw error;

        const groups = data.map(row => ({
            ...row.groups,
            role:      row.role,
            joined_at: row.joined_at,
        }));

        res.json(groups);
    } catch (err) {
        next(err);
    }
});

// ── POST /api/groups ──────────────────────────────────────────
// Create a new group; creator is automatically added as admin
router.post('/', authenticate, async (req, res, next) => {
    try {
        const { name, description, category } = req.body;

        if (!name) {
            return res.status(400).json({ error: 'Group name is required' });
        }

        // Insert group
        const { data: group, error: gErr } = await supabase
            .from('groups')
            .insert({ name, description, category: category || 'other', created_by: req.user.id })
            .select()
            .single();

        if (gErr) throw gErr;

        // Add creator as admin member
        const { error: mErr } = await supabase
            .from('group_members')
            .insert({ group_id: group.id, user_id: req.user.id, role: 'admin' });

        if (mErr) throw mErr;

        res.status(201).json(group);
    } catch (err) {
        next(err);
    }
});

// ── GET /api/groups/:id ───────────────────────────────────────
// Fetch group details (only if the user is a member)
router.get('/:id', authenticate, async (req, res, next) => {
    try {
        const { id } = req.params;

        // Verify membership
        const { data: membership } = await supabase
            .from('group_members')
            .select('role')
            .eq('group_id', id)
            .eq('user_id', req.user.id)
            .maybeSingle();

        if (!membership) {
            return res.status(403).json({ error: 'Access denied – not a member of this group' });
        }

        // Fetch group with members
        const { data: group, error } = await supabase
            .from('groups')
            .select('*, group_members(*, profiles(*))')
            .eq('id', id)
            .single();

        if (error) throw error;

        res.json({ ...group, currentUserRole: membership.role });
    } catch (err) {
        next(err);
    }
});

// ── POST /api/groups/:id/members ──────────────────────────────
// Invite a user to a group by email (admin only)
router.post('/:id/members', authenticate, async (req, res, next) => {
    try {
        const { id }    = req.params;
        const { email } = req.body;

        if (!email) return res.status(400).json({ error: 'Email is required' });

        // Check admin permission
        const { data: admin } = await supabase
            .from('group_members')
            .select('role')
            .eq('group_id', id)
            .eq('user_id', req.user.id)
            .maybeSingle();

        if (!admin || admin.role !== 'admin') {
            return res.status(403).json({ error: 'Only group admins can invite members' });
        }

        // Find the user profile by email
        const { data: profile, error: pErr } = await supabase
            .from('profiles')
            .select('id, email, full_name')
            .eq('email', email.toLowerCase())
            .maybeSingle();

        if (pErr) throw pErr;
        if (!profile) {
            return res.status(404).json({ error: 'No user found with that email address' });
        }

        // Add member
        const { data: member, error: mErr } = await supabase
            .from('group_members')
            .insert({ group_id: id, user_id: profile.id, role: 'member' })
            .select('*, profiles(*)')
            .single();

        if (mErr) {
            if (mErr.code === '23505') {
                return res.status(409).json({ error: 'User is already a member of this group' });
            }
            throw mErr;
        }

        res.status(201).json(member);
    } catch (err) {
        next(err);
    }
});

// ── GET /api/groups/:id/balances ──────────────────────────────
// Calculate and return balances + simplified debts for a group
router.get('/:id/balances', authenticate, async (req, res, next) => {
    try {
        const { id } = req.params;

        // Verify membership
        const { data: membership } = await supabase
            .from('group_members')
            .select('role')
            .eq('group_id', id)
            .eq('user_id', req.user.id)
            .maybeSingle();

        if (!membership) {
            return res.status(403).json({ error: 'Access denied' });
        }

        // Fetch members
        const { data: membersData } = await supabase
            .from('group_members')
            .select('user_id, profiles(id, full_name, email, avatar_url)')
            .eq('group_id', id);

        const members = membersData.map(m => m.profiles);

        // Fetch expenses with splits
        const { data: expenses, error: eErr } = await supabase
            .from('expenses')
            .select('*, expense_splits(*)')
            .eq('group_id', id);

        if (eErr) throw eErr;

        // Fetch settlements
        const { data: settlements, error: sErr } = await supabase
            .from('settlements')
            .select('*')
            .eq('group_id', id);

        if (sErr) throw sErr;

        const { netByUser, owedToUser, owedByUser } = calculateBalances(
            expenses ?? [],
            settlements ?? [],
            members
        );

        const simplifiedDebts = simplifyDebts(netByUser);

        // Enrich debts with profile names
        const profileMap = Object.fromEntries(members.map(m => [m.id, m]));
        const enrichedDebts = simplifiedDebts.map(d => ({
            from:       d.from,
            to:         d.to,
            amount:     d.amount,
            fromProfile: profileMap[d.from] ?? null,
            toProfile:   profileMap[d.to]   ?? null,
        }));

        res.json({
            members: members.map(m => ({
                ...m,
                netBalance: netByUser[m.id] ?? 0,
                owedTo:     owedToUser[m.id] ?? 0,
                owedBy:     owedByUser[m.id] ?? 0,
            })),
            simplifiedDebts: enrichedDebts,
        });
    } catch (err) {
        next(err);
    }
});

// ── DELETE /api/groups/:id ────────────────────────────────────
// Delete a group (creator only)
router.delete('/:id', authenticate, async (req, res, next) => {
    try {
        const { id } = req.params;

        const { data: group } = await supabase
            .from('groups')
            .select('created_by')
            .eq('id', id)
            .maybeSingle();

        if (!group) return res.status(404).json({ error: 'Group not found' });
        if (group.created_by !== req.user.id) {
            return res.status(403).json({ error: 'Only the group creator can delete it' });
        }

        const { error } = await supabase.from('groups').delete().eq('id', id);
        if (error) throw error;

        res.json({ message: 'Group deleted successfully' });
    } catch (err) {
        next(err);
    }
});

export default router;
