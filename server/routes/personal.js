import { Router }       from 'express';
import { createClient }  from '@supabase/supabase-js';
import { authenticate }  from '../middleware/auth.js';

const router   = Router();
const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } }
);

// ══════════════════════════════════════════════════════════════
//  ACCOUNTS
// ══════════════════════════════════════════════════════════════

// ── GET /api/personal/accounts ────────────────────────────────
router.get('/accounts', authenticate, async (req, res, next) => {
    try {
        const { data, error } = await supabase
            .from('personal_accounts')
            .select('*')
            .eq('user_id', req.user.id)
            .order('created_at', { ascending: true });

        if (error) throw error;
        res.json(data);
    } catch (err) { next(err); }
});

// ── POST /api/personal/accounts ───────────────────────────────
router.post('/accounts', authenticate, async (req, res, next) => {
    try {
        const { name, type = 'Savings', initial_balance = 0, theme_id = 'default' } = req.body;
        if (!name) return res.status(400).json({ error: 'Account name is required' });

        const { data, error } = await supabase
            .from('personal_accounts')
            .insert({
                user_id: req.user.id,
                name,
                type,
                initial_balance: Number(initial_balance),
                theme_id,
            })
            .select()
            .single();

        if (error) throw error;
        res.status(201).json(data);
    } catch (err) { next(err); }
});

// ── DELETE /api/personal/accounts/:id ─────────────────────────
router.delete('/accounts/:id', authenticate, async (req, res, next) => {
    try {
        const { error } = await supabase
            .from('personal_accounts')
            .delete()
            .eq('id', req.params.id)
            .eq('user_id', req.user.id);

        if (error) throw error;
        res.json({ message: 'Account deleted' });
    } catch (err) { next(err); }
});

// ══════════════════════════════════════════════════════════════
//  TRANSACTIONS
// ══════════════════════════════════════════════════════════════

// ── GET /api/personal/transactions ────────────────────────────
router.get('/transactions', authenticate, async (req, res, next) => {
    try {
        const { search, type, semester } = req.query;

        let query = supabase
            .from('personal_transactions')
            .select('*, personal_accounts(id, name)')
            .eq('user_id', req.user.id)
            .order('date', { ascending: false })
            .order('created_at', { ascending: false });

        if (type && type !== 'all') {
            query = query.eq('type', type);
        }
        if (semester && semester !== 'All') {
            query = query.eq('semester', semester);
        }

        const { data, error } = await query;
        if (error) throw error;

        // Client-side search filter (Supabase doesn't support OR ilike easily)
        let result = data;
        if (search) {
            const s = search.toLowerCase();
            result = data.filter(tx =>
                tx.source_dest?.toLowerCase().includes(s) ||
                tx.category?.toLowerCase().includes(s)
            );
        }

        res.json(result);
    } catch (err) { next(err); }
});

// ── POST /api/personal/transactions ───────────────────────────
router.post('/transactions', authenticate, async (req, res, next) => {
    try {
        const { type, amount, source_dest, category = 'Other', account_id, date, semester } = req.body;

        if (!type || !amount || !source_dest || !account_id) {
            return res.status(400).json({ error: 'Missing required fields: type, amount, source_dest, account_id' });
        }

        const numAmount = Number(amount);
        if (isNaN(numAmount) || numAmount <= 0) {
            return res.status(400).json({ error: 'Amount must be a positive number' });
        }

        // Validate account ownership
        const { data: account } = await supabase
            .from('personal_accounts')
            .select('id, initial_balance')
            .eq('id', account_id)
            .eq('user_id', req.user.id)
            .maybeSingle();

        if (!account) return res.status(404).json({ error: 'Account not found' });

        // For debits, validate sufficient balance
        if (type === 'debit') {
            const { data: txs } = await supabase
                .from('personal_transactions')
                .select('type, amount')
                .eq('account_id', account_id)
                .eq('user_id', req.user.id);

            let balance = Number(account.initial_balance);
            (txs || []).forEach(tx => {
                balance += tx.type === 'credit' ? Number(tx.amount) : -Number(tx.amount);
            });

            if (numAmount > balance) {
                return res.status(400).json({
                    error: `Insufficient funds. Available balance: ₹${balance.toLocaleString('en-IN')}`
                });
            }
        }

        const insertData = {
            user_id: req.user.id,
            type,
            amount: numAmount,
            source_dest,
            category,
            account_id,
            date: date || new Date().toISOString().split('T')[0],
        };
        if (semester && semester !== 'None') insertData.semester = semester;

        const { data, error } = await supabase
            .from('personal_transactions')
            .insert(insertData)
            .select('*, personal_accounts(id, name)')
            .single();

        if (error) throw error;
        res.status(201).json(data);
    } catch (err) { next(err); }
});

// ── DELETE /api/personal/transactions/:id ─────────────────────
router.delete('/transactions/:id', authenticate, async (req, res, next) => {
    try {
        const { error } = await supabase
            .from('personal_transactions')
            .delete()
            .eq('id', req.params.id)
            .eq('user_id', req.user.id);

        if (error) throw error;
        res.json({ message: 'Transaction deleted' });
    } catch (err) { next(err); }
});

// ── GET /api/personal/transactions/export ─────────────────────
router.get('/transactions/export', authenticate, async (req, res, next) => {
    try {
        const { data, error } = await supabase
            .from('personal_transactions')
            .select('*, personal_accounts(name)')
            .eq('user_id', req.user.id)
            .order('date', { ascending: false });

        if (error) throw error;

        const header = 'Date,Type,Amount,Description,Category,Account,Semester\n';
        const rows = (data || []).map(tx =>
            `${tx.date},${tx.type},${tx.amount},"${tx.source_dest}","${tx.category}","${tx.personal_accounts?.name || ''}","${tx.semester || ''}"`
        ).join('\n');

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename=transactions.csv');
        res.send(header + rows);
    } catch (err) { next(err); }
});

// ══════════════════════════════════════════════════════════════
//  BUDGETS
// ══════════════════════════════════════════════════════════════

// ── GET /api/personal/budgets ─────────────────────────────────
router.get('/budgets', authenticate, async (req, res, next) => {
    try {
        const { data, error } = await supabase
            .from('personal_budgets')
            .select('*')
            .eq('user_id', req.user.id)
            .order('category', { ascending: true });

        if (error) throw error;
        res.json(data);
    } catch (err) { next(err); }
});

// ── POST /api/personal/budgets (upsert by category) ───────────
router.post('/budgets', authenticate, async (req, res, next) => {
    try {
        const { category, monthly_limit } = req.body;
        if (!category || !monthly_limit) {
            return res.status(400).json({ error: 'Category and monthly_limit are required' });
        }

        const { data, error } = await supabase
            .from('personal_budgets')
            .upsert(
                { user_id: req.user.id, category, monthly_limit: Number(monthly_limit) },
                { onConflict: 'user_id,category' }
            )
            .select()
            .single();

        if (error) throw error;
        res.status(201).json(data);
    } catch (err) { next(err); }
});

// ══════════════════════════════════════════════════════════════
//  LEND / BORROW
// ══════════════════════════════════════════════════════════════

// ── GET /api/personal/lend-borrows ────────────────────────────
router.get('/lend-borrows', authenticate, async (req, res, next) => {
    try {
        const { data, error } = await supabase
            .from('personal_lend_borrows')
            .select('*, personal_accounts(id, name)')
            .eq('user_id', req.user.id)
            .order('date', { ascending: false })
            .order('created_at', { ascending: false });

        if (error) throw error;
        res.json(data);
    } catch (err) { next(err); }
});

// ── POST /api/personal/lend-borrows ───────────────────────────
// Creates lend/borrow entry + auto-creates a matching transaction
router.post('/lend-borrows', authenticate, async (req, res, next) => {
    try {
        const { type, person, amount, date, account_id } = req.body;

        if (!type || !person || !amount || !account_id) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        // Insert lend/borrow record
        const { data: lb, error: lbErr } = await supabase
            .from('personal_lend_borrows')
            .insert({
                user_id: req.user.id,
                type,
                person,
                amount: Number(amount),
                date: date || new Date().toISOString().split('T')[0],
                account_id,
            })
            .select('*, personal_accounts(id, name)')
            .single();

        if (lbErr) throw lbErr;

        // Auto-create corresponding transaction
        await supabase.from('personal_transactions').insert({
            user_id: req.user.id,
            type: type === 'lend' ? 'debit' : 'credit',
            amount: Number(amount),
            source_dest: person,
            category: type === 'lend' ? 'Lent Money' : 'Borrowed Money',
            account_id,
            date: date || new Date().toISOString().split('T')[0],
        });

        res.status(201).json(lb);
    } catch (err) { next(err); }
});

// ── PATCH /api/personal/lend-borrows/:id/settle ───────────────
// Settles entry + creates reverse transaction
router.patch('/lend-borrows/:id/settle', authenticate, async (req, res, next) => {
    try {
        const { account_id } = req.body;

        // Fetch the entry
        const { data: lb } = await supabase
            .from('personal_lend_borrows')
            .select('*')
            .eq('id', req.params.id)
            .eq('user_id', req.user.id)
            .maybeSingle();

        if (!lb) return res.status(404).json({ error: 'Entry not found' });
        if (lb.status === 'settled') return res.status(400).json({ error: 'Already settled' });

        // Update status
        const { error: upErr } = await supabase
            .from('personal_lend_borrows')
            .update({ status: 'settled' })
            .eq('id', req.params.id)
            .eq('user_id', req.user.id);

        if (upErr) throw upErr;

        // Create reverse transaction
        await supabase.from('personal_transactions').insert({
            user_id: req.user.id,
            type: lb.type === 'lend' ? 'credit' : 'debit',
            amount: Number(lb.amount),
            source_dest: lb.person,
            category: lb.type === 'lend' ? 'Lend Received' : 'Borrow Returned',
            account_id: account_id || lb.account_id,
            date: new Date().toISOString().split('T')[0],
        });

        res.json({ message: 'Settled successfully' });
    } catch (err) { next(err); }
});

// ── DELETE /api/personal/lend-borrows/:id ─────────────────────
router.delete('/lend-borrows/:id', authenticate, async (req, res, next) => {
    try {
        const { error } = await supabase
            .from('personal_lend_borrows')
            .delete()
            .eq('id', req.params.id)
            .eq('user_id', req.user.id);

        if (error) throw error;
        res.json({ message: 'Entry deleted' });
    } catch (err) { next(err); }
});

// ══════════════════════════════════════════════════════════════
//  DASHBOARD SUMMARY
// ══════════════════════════════════════════════════════════════

// ── GET /api/personal/summary ─────────────────────────────────
router.get('/summary', authenticate, async (req, res, next) => {
    try {
        const [accountsRes, txsRes] = await Promise.all([
            supabase.from('personal_accounts').select('*').eq('user_id', req.user.id),
            supabase.from('personal_transactions').select('type, amount, account_id').eq('user_id', req.user.id),
        ]);

        if (accountsRes.error) throw accountsRes.error;
        if (txsRes.error) throw txsRes.error;

        const accounts = accountsRes.data || [];
        const transactions = txsRes.data || [];

        // Compute current balances per account
        const balances = {};
        accounts.forEach(acc => { balances[acc.id] = Number(acc.initial_balance); });
        transactions.forEach(tx => {
            if (balances[tx.account_id] !== undefined) {
                balances[tx.account_id] += tx.type === 'credit'
                    ? Number(tx.amount)
                    : -Number(tx.amount);
            }
        });

        const totalBalance = Object.values(balances).reduce((a, b) => a + b, 0);
        const totalIncome = transactions
            .filter(t => t.type === 'credit')
            .reduce((a, t) => a + Number(t.amount), 0);
        const totalExpenses = transactions
            .filter(t => t.type === 'debit')
            .reduce((a, t) => a + Number(t.amount), 0);

        res.json({
            totalBalance,
            totalIncome,
            totalExpenses,
            accountBalances: balances,
        });
    } catch (err) { next(err); }
});

export default router;
