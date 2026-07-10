import { useEffect, useState, useCallback } from 'react';
import api from '../lib/api';
import Modal from '../components/ui/Modal';
import { PageLoader, EmptyState, ErrorAlert, LoadingSpinner } from '../components/ui/Feedback';
import { Plus, Trash2, CheckCircle, ArrowRightLeft, X } from 'lucide-react';

const formatCurrency = (val) => '₹' + Number(val || 0).toLocaleString('en-IN');

export default function FinanceLendBorrow() {
    const [lendBorrows, setLendBorrows] = useState([]);
    const [accounts, setAccounts]       = useState([]);
    const [loading, setLoading]         = useState(true);
    const [error, setError]             = useState('');

    // Add modal
    const [showModal, setShowModal]   = useState(false);
    const [lbType, setLbType]         = useState('lend');
    const [person, setPerson]         = useState('');
    const [amount, setAmount]         = useState('');
    const [accountId, setAccountId]   = useState('');
    const [saving, setSaving]         = useState(false);
    const [formError, setFormError]   = useState('');

    // Settle modal
    const [showSettle, setShowSettle]         = useState(false);
    const [settleItem, setSettleItem]         = useState(null);
    const [settleAccountId, setSettleAccountId] = useState('');
    const [settleLoading, setSettleLoading]   = useState(false);

    const loadData = useCallback(async () => {
        try {
            setLoading(true);
            const [lbRes, accRes] = await Promise.all([
                api.get('/api/personal/lend-borrows'),
                api.get('/api/personal/accounts'),
            ]);
            setLendBorrows(lbRes.data || []);
            setAccounts(accRes.data || []);
        } catch (err) {
            setError(err.response?.data?.error || 'Failed to load');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { loadData(); }, [loadData]);

    const activeLends   = lendBorrows.filter(lb => lb.type === 'lend' && lb.status === 'active');
    const activeBorrows = lendBorrows.filter(lb => lb.type === 'borrow' && lb.status === 'active');
    const settledItems  = lendBorrows.filter(lb => lb.status === 'settled');

    const totalLent     = activeLends.reduce((s, lb) => s + Number(lb.amount), 0);
    const totalBorrowed = activeBorrows.reduce((s, lb) => s + Number(lb.amount), 0);

    const handleAdd = async (e) => {
        e.preventDefault();
        setFormError('');
        if (!person || !amount || !accountId) return setFormError('Fill all fields');

        setSaving(true);
        try {
            await api.post('/api/personal/lend-borrows', {
                type: lbType,
                person: person.trim(),
                amount: Number(amount),
                account_id: accountId,
            });
            setShowModal(false);
            setPerson(''); setAmount('');
            loadData();
        } catch (err) {
            setFormError(err.response?.data?.error || 'Failed to add');
        } finally {
            setSaving(false);
        }
    };

    const openSettle = (lb) => {
        setSettleItem(lb);
        setSettleAccountId(lb.account_id || (accounts.length > 0 ? accounts[0].id : ''));
        setShowSettle(true);
    };

    const confirmSettle = async () => {
        if (!settleItem || !settleAccountId) return;
        setSettleLoading(true);
        try {
            await api.patch(`/api/personal/lend-borrows/${settleItem.id}/settle`, {
                account_id: settleAccountId,
            });
            setShowSettle(false);
            setSettleItem(null);
            loadData();
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to settle');
        } finally {
            setSettleLoading(false);
        }
    };

    const handleDelete = async (id) => {
        if (!confirm('Delete this record?')) return;
        try {
            await api.delete(`/api/personal/lend-borrows/${id}`);
            loadData();
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to delete');
        }
    };

    const openAddModal = () => {
        if (accounts.length === 0) {
            alert('Add a bank account first.');
            return;
        }
        setAccountId(accounts[0].id);
        setShowModal(true);
    };

    if (loading) return <PageLoader message="Loading records…" />;

    return (
        <div className="animate-fade-in space-y-6">
            {error && <ErrorAlert message={error} onRetry={loadData} />}

            <h1 className="text-2xl font-bold text-white">Lend & Borrow</h1>

            {/* Summary Cards */}
            <div className="grid grid-cols-2 gap-4">
                <div className="glass-card p-5 border-emerald-800/20">
                    <p className="text-white/40 text-xs font-bold uppercase tracking-wider mb-2">To Receive</p>
                    <p className="text-2xl font-black text-emerald-400">{formatCurrency(totalLent)}</p>
                </div>
                <div className="glass-card p-5 border-red-800/20">
                    <p className="text-white/40 text-xs font-bold uppercase tracking-wider mb-2">To Return</p>
                    <p className="text-2xl font-black text-red-400">{formatCurrency(totalBorrowed)}</p>
                </div>
            </div>

            {/* Add button */}
            <button onClick={openAddModal} className="btn-primary w-full justify-center py-3.5">
                <Plus className="w-4 h-4" /> Add New Entry
            </button>

            {/* Active Lends */}
            {activeLends.length > 0 && (
                <div>
                    <h2 className="section-label">�� Money I Lent (To Receive)</h2>
                    <div className="space-y-2">
                        {activeLends.map(lb => (
                            <LendBorrowItem
                                key={lb.id} lb={lb}
                                onSettle={openSettle} onDelete={handleDelete}
                            />
                        ))}
                    </div>
                </div>
            )}

            {/* Active Borrows */}
            {activeBorrows.length > 0 && (
                <div>
                    <h2 className="section-label">❤️ Money I Borrowed (To Return)</h2>
                    <div className="space-y-2">
                        {activeBorrows.map(lb => (
                            <LendBorrowItem
                                key={lb.id} lb={lb}
                                onSettle={openSettle} onDelete={handleDelete}
                            />
                        ))}
                    </div>
                </div>
            )}

            {/* Settled */}
            {settledItems.length > 0 && (
                <div>
                    <h2 className="section-label">✅ Settled</h2>
                    <div className="space-y-2">
                        {settledItems.map(lb => (
                            <div key={lb.id} className="glass-card p-4 flex items-center gap-3 opacity-50">
                                <div className="flex-1 min-w-0">
                                    <p className="text-white font-semibold text-sm">{lb.person}</p>
                                    <p className="text-white/40 text-xs mt-0.5">
                                        {lb.type === 'lend' ? 'Lent' : 'Borrowed'}  {lb.date}
                                    </p>
                                </div>
                                <p className="text-white/50 font-bold text-sm">{formatCurrency(lb.amount)}</p>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {lendBorrows.length === 0 && (
                <EmptyState
                    icon={ArrowRightLeft}
                    title="No records yet"
                    description="Add a lend or borrow to start tracking."
                />
            )}

            {/* Add Modal */}
            <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="Add Entry" size="sm">
                <form onSubmit={handleAdd} className="space-y-5">
                    <ErrorAlert message={formError} />

                    {/* Type toggle */}
                    <div className="flex gap-1 p-1 bg-surface-muted rounded-xl">
                        <button
                            type="button"
                            onClick={() => setLbType('lend')}
                            className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-all
                                        ${lbType === 'lend' ? 'bg-surface-card text-white shadow-card' : 'text-white/50'}`}
                        >
                            I Lent Money
                        </button>
                        <button
                            type="button"
                            onClick={() => setLbType('borrow')}
                            className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-all
                                        ${lbType === 'borrow' ? 'bg-surface-card text-white shadow-card' : 'text-white/50'}`}
                        >
                            I Borrowed Money
                        </button>
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">Person Name</label>
                        <input
                            type="text" className="input-field"
                            placeholder="e.g. Rahul"
                            value={person} onChange={e => setPerson(e.target.value)} required
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">Amount (₹)</label>
                        <input
                            type="number" step="0.01" min="0.01" className="input-field"
                            placeholder="0.00"
                            value={amount} onChange={e => setAmount(e.target.value)} required
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">Account</label>
                        <div className="flex flex-wrap gap-2">
                            {accounts.map(acc => (
                                <button
                                    key={acc.id}
                                    type="button"
                                    onClick={() => setAccountId(acc.id)}
                                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all
                                                ${accountId === acc.id
                                                    ? 'bg-brand-600 text-white'
                                                    : 'bg-surface-muted text-white/40 border border-surface-border'}`}
                                >
                                    {acc.name}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="flex gap-3">
                        <button type="button" onClick={() => setShowModal(false)} className="btn-secondary flex-1 justify-center">
                            Cancel
                        </button>
                        <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center">
                            {saving ? <LoadingSpinner size="sm" /> : 'Add Record'}
                        </button>
                    </div>
                </form>
            </Modal>

            {/* Settle Modal */}
            <Modal isOpen={showSettle} onClose={() => setShowSettle(false)} title="Settle Entry" size="sm">
                <div className="space-y-5">
                    <p className="text-white/50 text-sm">
                        Confirming {formatCurrency(settleItem?.amount)} with <strong className="text-white">{settleItem?.person}</strong>
                    </p>

                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">
                            Receive/Pay From Account
                        </label>
                        <div className="flex flex-wrap gap-2">
                            {accounts.map(acc => (
                                <button
                                    key={acc.id}
                                    onClick={() => setSettleAccountId(acc.id)}
                                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all
                                                ${settleAccountId === acc.id
                                                    ? 'bg-brand-600 text-white'
                                                    : 'bg-surface-muted text-white/40 border border-surface-border'}`}
                                >
                                    {acc.name}
                                </button>
                            ))}
                        </div>
                    </div>

                    <button
                        onClick={confirmSettle}
                        disabled={settleLoading}
                        className="w-full inline-flex items-center justify-center gap-2 px-5 py-3
                                   bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl
                                   transition-all shadow-glow"
                    >
                        {settleLoading ? <LoadingSpinner size="sm" /> : <CheckCircle className="w-4 h-4" />}
                        Confirm Settlement
                    </button>
                </div>
            </Modal>
        </div>
    );
}

function LendBorrowItem({ lb, onSettle, onDelete }) {
    return (
        <div className="glass-card p-4 flex items-center gap-3">
            <div className="flex-1 min-w-0">
                <p className="text-white font-semibold text-sm">{lb.person}</p>
                <p className="text-white/40 text-xs mt-0.5">
                    {lb.type === 'lend' ? 'Lent' : 'Borrowed'}  {lb.date}
                </p>
            </div>
            <div className="flex items-center gap-3 flex-shrink-0">
                <p className={`font-black text-sm ${lb.type === 'lend' ? 'text-emerald-400' : 'text-red-400'}`}>
                    {formatCurrency(lb.amount)}
                </p>
                <div className="flex items-center gap-1.5">
                    <button
                        onClick={() => onSettle(lb)}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg
                                   bg-emerald-900/30 text-emerald-400 text-xs font-bold
                                   hover:bg-emerald-900/50 transition-all"
                    >
                        <CheckCircle className="w-3.5 h-3.5" /> Settle
                    </button>
                    <button
                        onClick={() => onDelete(lb.id)}
                        className="p-1.5 rounded-lg bg-red-900/20 text-red-400 hover:bg-red-900/40 transition-all"
                    >
                        <Trash2 className="w-3.5 h-3.5" />
                    </button>
                </div>
            </div>
        </div>
    );
}
