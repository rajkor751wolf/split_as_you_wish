import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import Avatar from '../components/ui/Avatar';
import { PageLoader, ErrorAlert, LoadingSpinner } from '../components/ui/Feedback';
import { ArrowLeft, Plus, Minus, DollarSign, Percent, Equal } from 'lucide-react';

const SPLIT_TYPES = [
    { id: 'equal',      label: 'Equal',      icon: Equal,      desc: 'Split evenly among selected members' },
    { id: 'exact',      label: 'Exact',      icon: DollarSign, desc: 'Specify exact amount for each person' },
    { id: 'percentage', label: 'Percentage', icon: Percent,    desc: 'Split by percentage (must total 100%)' },
    { id: 'shares',     label: 'Shares',     icon: Plus,       desc: 'Split proportionally by shares' },
    { id: 'adjustment', label: 'Adjustment', icon: Minus,      desc: 'Equal split + specific adjustments' },
];

const CATEGORIES = [
    { value: 'general',       label: '💳 General'       },
    { value: 'food',          label: '🍕 Food & Drink'  },
    { value: 'transport',     label: '🚗 Transport'     },
    { value: 'accommodation', label: '🏨 Accommodation' },
    { value: 'utilities',     label: '💡 Utilities'     },
    { value: 'entertainment', label: '🎬 Entertainment' },
];

export default function AddExpense() {
    const { id: groupId } = useParams();
    const { user }        = useAuth();
    const navigate        = useNavigate();

    const [members,     setMembers]     = useState([]);
    const [loadingGrp,  setLoadingGrp]  = useState(true);
    const [groupName,   setGroupName]   = useState('');
    const [error,       setError]       = useState('');
    const [submitting,  setSubmitting]  = useState(false);

    // Form state
    const [description, setDescription] = useState('');
    const [amount,      setAmount]      = useState('');
    const [category,    setCategory]    = useState('general');
    const [paidBy,      setPaidBy]      = useState('');
    const [expenseDate, setExpenseDate] = useState(new Date().toISOString().split('T')[0]);
    const [notes,       setNotes]       = useState('');
    const [splitType,   setSplitType]   = useState('equal');

    // Which members participate (for equal splits)
    const [selected,    setSelected]    = useState({});
    // Custom split values
    const [splitValues, setSplitValues] = useState({});

    // Load group members
    useEffect(() => {
        async function load() {
            try {
                const { data } = await api.get(`/api/groups/${groupId}`);
                setGroupName(data.name);
                const mems = data.group_members?.map(m => m.profiles) ?? [];
                setMembers(mems);
                // Default: select all, paid by current user
                const sel = Object.fromEntries(mems.map(m => [m.id, true]));
                setSelected(sel);
                const vals = Object.fromEntries(mems.map(m => [m.id, '']));
                setSplitValues(vals);
                setPaidBy(user.id);
            } catch (err) {
                setError(err.response?.data?.error || 'Failed to load group');
            } finally {
                setLoadingGrp(false);
            }
        }
        load();
    }, [groupId, user.id]);

    const toggleMember = (uid) => {
        setSelected(prev => ({ ...prev, [uid]: !prev[uid] }));
    };

    // Derived: participants for non-equal splits
    const participants = members.filter(m => selected[m.id]);

    // Computed equal share preview
    const equalShare = participants.length > 0 && amount
        ? (Number(amount) / participants.length).toFixed(2)
        : '—';

    // Percentage sum
    const pctSum = participants.reduce((acc, m) => acc + (Number(splitValues[m.id]) || 0), 0);
    // Shares sum
    const sharesSum = participants.reduce((acc, m) => acc + (Number(splitValues[m.id]) || 0), 0);
    // Adjustments sum
    const adjSum = participants.reduce((acc, m) => acc + (Number(splitValues[m.id]) || 0), 0);
    const adjBase = participants.length > 0 && amount 
        ? ((Number(amount) - adjSum) / participants.length).toFixed(2)
        : '—';

    async function handleSubmit(e) {
        e.preventDefault();
        setError('');

        if (!description.trim())      return setError('Please enter a description');
        if (!amount || Number(amount) <= 0) return setError('Please enter a valid amount');
        if (!paidBy)                  return setError('Please select who paid');
        if (participants.length === 0) return setError('Please select at least one member');

        if (splitType === 'percentage' && Math.abs(pctSum - 100) > 0.01) {
            return setError(`Percentages must sum to 100% (currently ${pctSum.toFixed(1)}%)`);
        }

        if (splitType === 'exact') {
            const exactSum = participants.reduce((a, m) => a + (Number(splitValues[m.id]) || 0), 0);
            if (Math.abs(exactSum - Number(amount)) > 0.02) {
                return setError(`Exact amounts must sum to ₹${Number(amount).toFixed(2)} (currently ₹${exactSum.toFixed(2)})`);
            }
        }

        // Build splits payload
        let splits = null;
        if (splitType === 'equal') {
            splits = participants.map(m => ({ user_id: m.id }));
        } else {
            splits = participants.map(m => ({
                user_id:    m.id,
                amount:     (splitType === 'exact' || splitType === 'adjustment') ? Number(splitValues[m.id]) : undefined,
                percentage: splitType === 'percentage' ? Number(splitValues[m.id]) : undefined,
                shares:     splitType === 'shares' ? Number(splitValues[m.id]) : undefined,
            }));
        }

        try {
            setSubmitting(true);
            await api.post('/api/expenses', {
                group_id:    groupId,
                description: description.trim(),
                total_amount: Number(amount),
                category,
                split_type:  splitType,
                paid_by:     paidBy,
                expense_date: expenseDate,
                notes:       notes.trim() || undefined,
                splits,
            });
            navigate(`/groups/${groupId}`);
        } catch (err) {
            setError(err.response?.data?.error || 'Failed to add expense');
        } finally {
            setSubmitting(false);
        }
    }

    if (loadingGrp) return <PageLoader message="Loading group…" />;

    return (
        <div className="max-w-2xl mx-auto animate-fade-in">
            {/* Back */}
            <button
                onClick={() => navigate(`/groups/${groupId}`)}
                className="flex items-center gap-2 text-white/50 hover:text-white
                           text-sm mb-6 transition-colors group"
            >
                <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
                {groupName}
            </button>

            <h1 className="text-2xl font-bold text-white mb-6">Add Expense</h1>

            <form onSubmit={handleSubmit} className="space-y-6">
                <ErrorAlert message={error} />

                {/* Basic info card */}
                <div className="glass-card p-6 space-y-5">
                    <h2 className="text-sm font-bold text-white/70 uppercase tracking-wider">Expense Details</h2>

                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">Description *</label>
                        <input
                            id="expense-description"
                            type="text"
                            className="input-field"
                            placeholder="e.g. Dinner at Nobu 🍣"
                            value={description}
                            onChange={e => setDescription(e.target.value)}
                            required
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-medium text-white/50 mb-1.5">Amount *</label>
                            <div className="relative">
                                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-white/40 text-sm">₹</span>
                                <input
                                    id="expense-amount"
                                    type="number"
                                    step="0.01"
                                    min="0.01"
                                    className="input-field pl-8"
                                    placeholder="0.00"
                                    value={amount}
                                    onChange={e => setAmount(e.target.value)}
                                    required
                                />
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-white/50 mb-1.5">Date</label>
                            <input
                                id="expense-date"
                                type="date"
                                className="input-field"
                                value={expenseDate}
                                onChange={e => setExpenseDate(e.target.value)}
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-medium text-white/50 mb-1.5">Category</label>
                            <select
                                id="expense-category"
                                className="select-field"
                                value={category}
                                onChange={e => setCategory(e.target.value)}
                            >
                                {CATEGORIES.map(c => (
                                    <option key={c.value} value={c.value}>{c.label}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-white/50 mb-1.5">Paid by *</label>
                            <select
                                id="expense-paid-by"
                                className="select-field"
                                value={paidBy}
                                onChange={e => setPaidBy(e.target.value)}
                                required
                            >
                                {members.map(m => (
                                    <option key={m.id} value={m.id}>
                                        {m.id === user.id ? `You (${m.full_name})` : m.full_name}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">Notes (optional)</label>
                        <textarea
                            id="expense-notes"
                            className="input-field resize-none"
                            rows={2}
                            placeholder="Any additional context…"
                            value={notes}
                            onChange={e => setNotes(e.target.value)}
                        />
                    </div>
                </div>

                {/* Split type selector */}
                <div className="glass-card p-6">
                    <h2 className="text-sm font-bold text-white/70 uppercase tracking-wider mb-4">Split Method</h2>
                    <div className="grid grid-cols-3 gap-3">
                        {SPLIT_TYPES.map(({ id, label, icon: Icon, desc }) => (
                            <button
                                key={id}
                                type="button"
                                id={`split-type-${id}`}
                                onClick={() => setSplitType(id)}
                                className={`flex flex-col items-center gap-2 p-4 rounded-xl border
                                            transition-all duration-200 text-center
                                            ${splitType === id
                                                ? 'bg-brand-800/50 border-brand-600 shadow-glow'
                                                : 'bg-surface-muted border-surface-border hover:border-brand-700'}`}
                            >
                                <Icon className={`w-5 h-5 ${splitType === id ? 'text-brand-400' : 'text-white/40'}`} />
                                <span className={`text-sm font-semibold ${splitType === id ? 'text-white' : 'text-white/60'}`}>
                                    {label}
                                </span>
                                <span className="text-xs text-white/30 hidden lg:block">{desc}</span>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Member split configuration */}
                <div className="glass-card p-6">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-sm font-bold text-white/70 uppercase tracking-wider">Split Among</h2>
                        {splitType === 'equal' && amount && (
                            <span className="badge-purple">
                                ₹{equalShare} each
                            </span>
                        )}
                        {splitType === 'percentage' && (
                            <span className={`badge ${Math.abs(pctSum - 100) < 0.01 ? 'badge-green' : 'badge-red'}`}>
                                {pctSum.toFixed(1)}% / 100%
                            </span>
                        )}
                        {splitType === 'shares' && (
                            <span className="badge-purple">
                                Total: {sharesSum} shares
                            </span>
                        )}
                        {splitType === 'adjustment' && amount && (
                            <span className="badge-purple">
                                Base: ₹{adjBase} each
                            </span>
                        )}
                    </div>

                    <div className="space-y-2">
                        {members.map(m => {
                            const isSelected = !!selected[m.id];
                            return (
                                <div
                                    key={m.id}
                                    className={`flex items-center gap-3 p-3 rounded-xl border transition-all duration-200
                                                ${isSelected
                                                    ? 'border-brand-700/50 bg-brand-900/20'
                                                    : 'border-surface-border bg-surface-muted/30'}`}
                                >
                                    {/* Checkbox */}
                                    <button
                                        type="button"
                                        onClick={() => toggleMember(m.id)}
                                        className={`w-5 h-5 rounded-md border-2 flex-shrink-0 flex items-center justify-center
                                                    transition-all duration-200
                                                    ${isSelected
                                                        ? 'bg-brand-600 border-brand-600'
                                                        : 'border-surface-border'}`}
                                        aria-label={`Toggle ${m.full_name}`}
                                    >
                                        {isSelected && (
                                            <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                            </svg>
                                        )}
                                    </button>

                                    <Avatar profile={m} size="sm" />

                                    <span className="flex-1 text-white text-sm font-medium truncate">
                                        {m.id === user.id ? `You (${m.full_name})` : m.full_name}
                                    </span>

                                    {/* Value input for exact/percentage/shares/adjustment */}
                                    {splitType !== 'equal' && isSelected && (
                                        <div className="relative w-28">
                                            {(splitType === 'exact' || splitType === 'adjustment') && (
                                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40 text-xs">
                                                    {splitType === 'adjustment' ? '+' : ''}₹
                                                </span>
                                            )}
                                            <input
                                                type="number"
                                                step="0.01"
                                                min={splitType === 'adjustment' ? undefined : "0"}
                                                className="input-field py-1.5 text-sm text-right pr-3 pl-6"
                                                placeholder={splitType === 'percentage' ? '0' : '0.00'}
                                                value={splitValues[m.id] || ''}
                                                onChange={e => setSplitValues(prev => ({ ...prev, [m.id]: e.target.value }))}
                                            />
                                            {splitType === 'percentage' && (
                                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 text-xs">%</span>
                                            )}
                                            {splitType === 'shares' && (
                                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 text-xs">sh</span>
                                            )}
                                        </div>
                                    )}

                                    {/* Equal: show computed share */}
                                    {splitType === 'equal' && isSelected && amount && (
                                        <span className="text-white/50 text-sm w-20 text-right">₹{equalShare}</span>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Submit */}
                <div className="flex gap-3 pb-8">
                    <button
                        type="button"
                        onClick={() => navigate(`/groups/${groupId}`)}
                        className="btn-secondary flex-1 justify-center"
                    >
                        Cancel
                    </button>
                    <button
                        id="add-expense-submit"
                        type="submit"
                        disabled={submitting}
                        className="btn-primary flex-1 justify-center"
                    >
                        {submitting ? <LoadingSpinner size="sm" /> : 'Add Expense'}
                    </button>
                </div>
            </form>
        </div>
    );
}
