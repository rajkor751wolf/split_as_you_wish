import { useEffect, useState, useCallback } from 'react';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/ui/Modal';
import { PageLoader, EmptyState, ErrorAlert, LoadingSpinner } from '../components/ui/Feedback';
import { CreditCard, Plus, Trash2, Wallet } from 'lucide-react';

const ACCOUNT_TYPES = ['Savings', 'Checking / Current', 'Credit Card', 'Digital Wallet', 'Cash'];

const CARD_GRADIENTS = [
    'from-brand-700 to-violet-800',
    'from-blue-700 to-indigo-900',
    'from-emerald-700 to-teal-900',
    'from-rose-700 to-pink-900',
    'from-amber-700 to-orange-900',
    'from-slate-700 to-zinc-900',
    'from-cyan-700 to-blue-900',
    'from-fuchsia-700 to-purple-900',
];

const formatCurrency = (val) => '₹' + Number(val || 0).toLocaleString('en-IN');

export default function FinanceAccounts() {
    const { user } = useAuth();
    const [accounts, setAccounts]         = useState([]);
    const [transactions, setTransactions] = useState([]);
    const [loading, setLoading]           = useState(true);
    const [error, setError]               = useState('');

    // Modal
    const [showModal, setShowModal] = useState(false);
    const [name, setName]                   = useState('');
    const [type, setType]                   = useState(ACCOUNT_TYPES[0]);
    const [initialBalance, setInitialBalance] = useState('');
    const [saving, setSaving]               = useState(false);
    const [formError, setFormError]          = useState('');

    const loadData = useCallback(async () => {
        try {
            setLoading(true);
            const [accRes, txRes] = await Promise.all([
                api.get('/api/personal/accounts'),
                api.get('/api/personal/transactions'),
            ]);
            setAccounts(accRes.data || []);
            setTransactions(txRes.data || []);
        } catch (err) {
            setError(err.response?.data?.error || 'Failed to load accounts');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { loadData(); }, [loadData]);

    const calculateBalance = (accountId, initBal) => {
        return transactions
            .filter(t => t.account_id === accountId)
            .reduce((bal, tx) => bal + (tx.type === 'credit' ? Number(tx.amount) : -Number(tx.amount)), Number(initBal));
    };

    const handleAdd = async (e) => {
        e.preventDefault();
        setFormError('');
        if (!name.trim()) return setFormError('Account name is required');

        setSaving(true);
        try {
            await api.post('/api/personal/accounts', {
                name: name.trim(),
                type,
                initial_balance: Number(initialBalance) || 0,
            });
            setShowModal(false);
            setName('');
            setInitialBalance('');
            setType(ACCOUNT_TYPES[0]);
            loadData();
        } catch (err) {
            setFormError(err.response?.data?.error || 'Failed to add account');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id) => {
        if (!confirm('Delete this account? All linked transactions will also be deleted.')) return;
        try {
            await api.delete(`/api/personal/accounts/${id}`);
            loadData();
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to delete account');
        }
    };

    if (loading) return <PageLoader message="Loading accounts…" />;

    return (
        <div className="animate-fade-in space-y-6">
            {error && <ErrorAlert message={error} onRetry={loadData} />}

            <div className="flex items-center justify-between">
                <h1 className="text-2xl font-bold text-white">My Accounts</h1>
                <button onClick={() => setShowModal(true)} className="btn-primary">
                    <Plus className="w-4 h-4" /> Add Account
                </button>
            </div>

            {accounts.length === 0 ? (
                <EmptyState
                    icon={CreditCard}
                    title="No accounts found"
                    description="Add a bank account to start tracking your money."
                    action={
                        <button onClick={() => setShowModal(true)} className="btn-primary">
                            <Plus className="w-4 h-4" /> Add Account
                        </button>
                    }
                />
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {accounts.map((acc, i) => {
                        const gradient = CARD_GRADIENTS[i % CARD_GRADIENTS.length];
                        const currentBal = calculateBalance(acc.id, acc.initial_balance);
                        return (
                            <div
                                key={acc.id}
                                className={`bg-gradient-to-br ${gradient} rounded-2xl p-6 relative overflow-hidden
                                            shadow-card hover-lift min-h-[180px] flex flex-col justify-between`}
                            >
                                {/* Background decoration */}
                                <Wallet className="absolute -bottom-6 -right-6 w-28 h-28 text-white/[0.08]" />

                                {/* Top row */}
                                <div className="flex items-center justify-between">
                                    <span className="text-white/70 text-[10px] font-bold uppercase tracking-[1.5px]">
                                        {acc.type}
                                    </span>
                                    <CreditCard className="w-5 h-5 text-white/60" />
                                </div>

                                {/* Name */}
                                <p className="text-white text-xl font-black mt-3">{acc.name}</p>

                                {/* Bottom */}
                                <div className="flex items-end justify-between mt-auto pt-4">
                                    <div>
                                        <p className="text-white/60 text-[10px] font-bold uppercase tracking-wider mb-1">
                                            Available Balance
                                        </p>
                                        <p className="text-white text-2xl font-black">
                                            {formatCurrency(currentBal)}
                                        </p>
                                    </div>
                                    <button
                                        onClick={() => handleDelete(acc.id)}
                                        className="p-2.5 rounded-xl bg-black/20 hover:bg-black/40 text-white/60 hover:text-white
                                                   transition-all"
                                        title="Delete account"
                                    >
                                        <Trash2 className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Add Account Modal */}
            <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="Add Bank Account" size="sm">
                <form onSubmit={handleAdd} className="space-y-5">
                    <ErrorAlert message={formError} />

                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">Bank Name</label>
                        <input
                            type="text"
                            className="input-field"
                            placeholder="e.g. HDFC, SBI, ICICI"
                            value={name}
                            onChange={e => setName(e.target.value)}
                            required
                            autoFocus
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">Account Type</label>
                        <div className="flex flex-wrap gap-2">
                            {ACCOUNT_TYPES.map(t => (
                                <button
                                    key={t}
                                    type="button"
                                    onClick={() => setType(t)}
                                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all
                                                ${type === t
                                                    ? 'bg-brand-600 text-white shadow-glow'
                                                    : 'bg-surface-muted text-white/50 border border-surface-border hover:border-brand-700'}`}
                                >
                                    {t}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">Initial Balance (₹)</label>
                        <input
                            type="number"
                            step="0.01"
                            className="input-field"
                            placeholder="0.00"
                            value={initialBalance}
                            onChange={e => setInitialBalance(e.target.value)}
                        />
                    </div>

                    <div className="flex gap-3">
                        <button type="button" onClick={() => setShowModal(false)} className="btn-secondary flex-1 justify-center">
                            Cancel
                        </button>
                        <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center">
                            {saving ? <LoadingSpinner size="sm" /> : 'Add Account'}
                        </button>
                    </div>
                </form>
            </Modal>
        </div>
    );
}
