import { useEffect, useState, useCallback } from 'react';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/ui/Modal';
import { PageLoader, EmptyState, ErrorAlert, LoadingSpinner } from '../components/ui/Feedback';
import {
    Plus, Trash2, Download, Search, GraduationCap,
    ArrowUpRight, ArrowDownRight, ListOrdered, Lock
} from 'lucide-react';

const CATEGORIES = ['Food', 'Rent', 'Salary', 'Entertainment', 'Utilities', 'Transportation', 'Shopping', 'Canteen', 'Stationery', 'Other'];
const SEMESTERS  = ['None', 'Sem 1', 'Sem 2', 'Sem 3', 'Sem 4', 'Sem 5', 'Sem 6', 'Sem 7', 'Sem 8'];

const formatCurrency = (val) => '₹' + Number(val || 0).toLocaleString('en-IN');

export default function FinanceTransactions() {
    const { user } = useAuth();
    const [transactions, setTransactions] = useState([]);
    const [accounts, setAccounts]         = useState([]);
    const [loading, setLoading]           = useState(true);
    const [error, setError]               = useState('');

    // Filters
    const [searchTerm, setSearchTerm]       = useState('');
    const [filterType, setFilterType]       = useState('all');
    const [filterSemester, setFilterSemester] = useState('All');

    // Modal
    const [showModal, setShowModal]   = useState(false);
    const [txType, setTxType]         = useState('debit');
    const [amount, setAmount]         = useState('');
    const [sourceDest, setSourceDest] = useState('');
    const [category, setCategory]     = useState(CATEGORIES[0]);
    const [accountId, setAccountId]   = useState('');
    const [txDate, setTxDate]         = useState(new Date().toISOString().split('T')[0]);
    const [selectedSem, setSelectedSem] = useState('None');
    const [saving, setSaving]         = useState(false);
    const [formError, setFormError]   = useState('');

    const loadData = useCallback(async () => {
        try {
            setLoading(true);
            const [txRes, accRes] = await Promise.all([
                api.get('/api/personal/transactions'),
                api.get('/api/personal/accounts'),
            ]);
            setTransactions(txRes.data || []);
            setAccounts(accRes.data || []);
        } catch (err) {
            setError(err.response?.data?.error || 'Failed to load');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { loadData(); }, [loadData]);

    // Client-side filtering
    const filtered = transactions.filter(tx => {
        const matchSearch = !searchTerm ||
            tx.source_dest?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            tx.category?.toLowerCase().includes(searchTerm.toLowerCase());
        const matchType = filterType === 'all' || tx.type === filterType;
        const matchSem = filterSemester === 'All' || tx.semester === filterSemester;
        return matchSearch && matchType && matchSem;
    });

    const handleAdd = async (e) => {
        e.preventDefault();
        setFormError('');
        if (!amount || !sourceDest || !accountId) return setFormError('Fill all required fields');

        setSaving(true);
        try {
            await api.post('/api/personal/transactions', {
                type: txType,
                amount: Number(amount),
                source_dest: sourceDest.trim(),
                category,
                account_id: accountId,
                date: txDate,
                semester: selectedSem !== 'None' ? selectedSem : undefined,
            });
            setShowModal(false);
            setAmount(''); setSourceDest('');
            loadData();
        } catch (err) {
            setFormError(err.response?.data?.error || 'Failed to add transaction');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id) => {
        if (!confirm('Delete this transaction?')) return;
        try {
            await api.delete(`/api/personal/transactions/${id}`);
            loadData();
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to delete');
        }
    };

    const handleExport = async () => {
        try {
            const res = await api.get('/api/personal/transactions/export', { responseType: 'blob' });
            const url = window.URL.createObjectURL(new Blob([res.data]));
            const link = document.createElement('a');
            link.href = url;
            link.download = 'transactions.csv';
            link.click();
            window.URL.revokeObjectURL(url);
        } catch (err) {
            alert('Failed to export');
        }
    };

    const openAddModal = () => {
        if (accounts.length === 0) {
            alert('Add a bank account first before creating transactions.');
            return;
        }
        setAccountId(accounts[0].id);
        setShowModal(true);
    };

    if (loading) return <PageLoader message="Loading transactions…" />;

    return (
        <div className="animate-fade-in space-y-5">
            {error && <ErrorAlert message={error} onRetry={loadData} />}

            <h1 className="text-2xl font-bold text-white">Transactions</h1>

            {/* Action buttons */}
            <div className="flex gap-3">
                <button onClick={handleExport} className="btn-secondary flex-1 justify-center">
                    <Download className="w-4 h-4" /> Export CSV
                </button>
                <button onClick={openAddModal} className="btn-primary flex-1 justify-center">
                    <Plus className="w-4 h-4" /> Add New
                </button>
            </div>

            {/* Search */}
            <div className="flex items-center gap-3 glass-card px-4 py-3">
                <Search className="w-4 h-4 text-white/30" />
                <input
                    type="text"
                    className="bg-transparent text-white text-sm w-full focus:outline-none placeholder-white/30"
                    placeholder="Search transactions…"
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                />
            </div>

            {/* Filters */}
            <div className="space-y-3">
                {/* Type filter */}
                <div className="flex gap-1 p-1 bg-surface-muted rounded-xl">
                    {[
                        { id: 'all', label: 'All', icon: ListOrdered },
                        { id: 'credit', label: 'Income', icon: ArrowUpRight },
                        { id: 'debit', label: 'Expenses', icon: ArrowDownRight },
                    ].map(f => (
                        <button
                            key={f.id}
                            onClick={() => setFilterType(f.id)}
                            className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-bold
                                        rounded-lg transition-all duration-200
                                        ${filterType === f.id
                                            ? 'bg-brand-600 text-white shadow-glow'
                                            : 'text-white/50 hover:text-white'}`}
                        >
                            <f.icon className="w-3.5 h-3.5" /> {f.label}
                        </button>
                    ))}
                </div>

                {/* Semester filter */}
                <div className="flex items-center gap-3">
                    <span className="text-white/30 text-[10px] font-bold uppercase tracking-wider flex-shrink-0">
                        Campus:
                    </span>
                    <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
                        <button
                            onClick={() => setFilterSemester('All')}
                            className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all
                                        border ${filterSemester === 'All'
                                            ? 'bg-brand-600 border-brand-600 text-white'
                                            : 'bg-surface-muted border-surface-border text-white/40 hover:text-white/60'}`}
                        >
                            Off
                        </button>
                        {SEMESTERS.filter(s => s !== 'None').map(s => (
                            <button
                                key={s}
                                onClick={() => setFilterSemester(s)}
                                className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold
                                            whitespace-nowrap transition-all border
                                            ${filterSemester === s
                                                ? 'bg-brand-600 border-brand-600 text-white'
                                                : 'bg-surface-muted border-surface-border text-white/40 hover:text-white/60'}`}
                            >
                                <GraduationCap className="w-3 h-3" /> {s}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* Transaction list */}
            <div className="glass-card">
                {filtered.length === 0 ? (
                    <div className="text-center text-white/40 text-sm py-12">
                        No transactions found.
                    </div>
                ) : (
                    <div className="divide-y divide-surface-border">
                        {filtered.map((tx, i) => (
                            <div key={tx.id} className="flex items-center gap-3 p-4 group hover:bg-surface-muted/30 transition-colors">
                                {/* Color bar */}
                                <div className={`w-1 self-stretch rounded-full flex-shrink-0
                                                ${tx.type === 'credit' ? 'bg-emerald-500' : 'bg-red-500'}`} />

                                {/* Content */}
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2">
                                        <p className="text-white font-semibold text-sm truncate">{tx.source_dest}</p>
                                        {tx.semester && (
                                            <span className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold
                                                           bg-brand-900/30 text-brand-400 border border-brand-800/30">
                                                <GraduationCap className="w-2.5 h-2.5" /> {tx.semester}
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-white/40 text-xs mt-0.5">
                                        {tx.category}{tx.personal_accounts?.name ? ` · ${tx.personal_accounts.name}` : ''}
                                    </p>
                                    <p className="text-white/25 text-[11px] mt-0.5">{tx.date}</p>
                                </div>

                                {/* Amount + actions */}
                                <div className="flex items-center gap-2">
                                    <p className={`font-black text-sm ${tx.type === 'credit' ? 'text-emerald-400' : 'text-red-400'}`}>
                                        {tx.type === 'credit' ? '+' : '-'}₹{Math.abs(tx.amount).toFixed(2)}
                                    </p>
                                    {i < 5 ? (
                                        <button
                                            onClick={() => handleDelete(tx.id)}
                                            className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg hover:bg-red-900/30
                                                       text-white/30 hover:text-red-400 transition-all"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                    ) : (
                                        <div className="p-1.5 rounded-lg bg-surface-muted">
                                            <Lock className="w-3 h-3 text-white/20" />
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Add Transaction Modal */}
            <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="New Transaction" size="md">
                <form onSubmit={handleAdd} className="space-y-5">
                    <ErrorAlert message={formError} />

                    {/* Type toggle */}
                    <div className="flex gap-1 p-1 bg-surface-muted rounded-xl">
                        <button
                            type="button"
                            onClick={() => setTxType('debit')}
                            className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-all
                                        ${txType === 'debit' ? 'bg-surface-card text-white shadow-card' : 'text-white/50'}`}
                        >
                            Expense
                        </button>
                        <button
                            type="button"
                            onClick={() => setTxType('credit')}
                            className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-all
                                        ${txType === 'credit' ? 'bg-surface-card text-white shadow-card' : 'text-white/50'}`}
                        >
                            Income
                        </button>
                    </div>

                    {/* Semester */}
                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">Campus Semester (Optional)</label>
                        <div className="flex flex-wrap gap-2">
                            {SEMESTERS.map(s => (
                                <button
                                    key={s}
                                    type="button"
                                    onClick={() => setSelectedSem(s)}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all
                                                ${selectedSem === s
                                                    ? 'bg-brand-600 text-white'
                                                    : 'bg-surface-muted text-white/40 border border-surface-border'}`}
                                >
                                    {s}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Amount */}
                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">Amount (₹)</label>
                        <input
                            type="number" step="0.01" min="0.01"
                            className="input-field"
                            placeholder="0.00"
                            value={amount}
                            onChange={e => setAmount(e.target.value)}
                            required
                        />
                    </div>

                    {/* Description */}
                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">
                            {txType === 'debit' ? 'Description' : 'Source'}
                        </label>
                        <input
                            type="text"
                            className="input-field"
                            placeholder={txType === 'debit' ? 'e.g. Lunch, Books' : 'e.g. Pocket Money'}
                            value={sourceDest}
                            onChange={e => setSourceDest(e.target.value)}
                            required
                        />
                    </div>

                    {/* Category */}
                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">Category</label>
                        <div className="flex flex-wrap gap-2">
                            {CATEGORIES.map(c => (
                                <button
                                    key={c}
                                    type="button"
                                    onClick={() => setCategory(c)}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all
                                                ${category === c
                                                    ? 'bg-brand-600 text-white'
                                                    : 'bg-surface-muted text-white/40 border border-surface-border'}`}
                                >
                                    {c}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Account */}
                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">Account</label>
                        <div className="flex flex-wrap gap-2">
                            {accounts.map(acc => (
                                <button
                                    key={acc.id}
                                    type="button"
                                    onClick={() => setAccountId(acc.id)}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all
                                                ${accountId === acc.id
                                                    ? 'bg-brand-600 text-white'
                                                    : 'bg-surface-muted text-white/40 border border-surface-border'}`}
                                >
                                    {acc.name}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Submit */}
                    <div className="flex gap-3">
                        <button type="button" onClick={() => setShowModal(false)} className="btn-secondary flex-1 justify-center">
                            Cancel
                        </button>
                        <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center">
                            {saving ? <LoadingSpinner size="sm" /> : 'Log Transaction'}
                        </button>
                    </div>
                </form>
            </Modal>
        </div>
    );
}
