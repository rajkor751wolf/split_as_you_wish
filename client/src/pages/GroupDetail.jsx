import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import api from '../lib/api';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import Avatar from '../components/ui/Avatar';
import Modal from '../components/ui/Modal';
import { PageLoader, EmptyState, ErrorAlert, LoadingSpinner } from '../components/ui/Feedback';
import {
    ArrowLeft, Plus, UserPlus, Receipt, ArrowRightLeft,
    TrendingUp, TrendingDown, Trash2, RefreshCw, Wallet, Users
} from 'lucide-react';

const CATEGORY_EMOJI = {
    food:          '🍕',
    transport:     '🚗',
    accommodation: '🏨',
    utilities:     '💡',
    entertainment: '🎬',
    general:       '💳',
};

function ExpenseRow({ expense, currentUserId, onDelete }) {
    const payer   = expense.profiles;
    const myShare = expense.expense_splits?.find(s => s.user_id === currentUserId);
    const iPaid   = expense.paid_by === currentUserId;
    const emoji   = CATEGORY_EMOJI[expense.category] || '💳';

    return (
        <div className="flex items-center gap-4 p-4 hover:bg-surface-muted/50
                        rounded-xl transition-colors group">
            {/* Category icon */}
            <div className="w-10 h-10 rounded-xl bg-surface-muted border border-surface-border
                            flex items-center justify-center text-lg flex-shrink-0">
                {emoji}
            </div>

            {/* Details */}
            <div className="flex-1 min-w-0">
                <p className="text-white font-semibold text-sm truncate">{expense.description}</p>
                <p className="text-white/40 text-xs mt-0.5">
                    <Avatar profile={payer} size="xs" className="inline-block mr-1 -mt-0.5" />
                    {payer?.full_name} paid · {new Date(expense.expense_date).toLocaleDateString('en-US', { month:'short', day:'numeric' })}
                </p>
            </div>

            {/* Amount info */}
            <div className="text-right flex-shrink-0">
                <p className="text-white font-semibold text-sm">
                    ₹{Number(expense.total_amount).toFixed(2)}
                </p>
                {myShare && !iPaid && (
                    <p className="text-red-400 text-xs">your share: ₹{Number(myShare.amount).toFixed(2)}</p>
                )}
                {iPaid && (
                    <p className="text-emerald-400 text-xs">you paid</p>
                )}
            </div>

            {/* Delete */}
            {onDelete && (
                <button
                    onClick={() => onDelete(expense.id)}
                    className="opacity-0 group-hover:opacity-100 p-2 rounded-lg hover:bg-red-900/30
                               text-white/30 hover:text-red-400 transition-all duration-150"
                    aria-label="Delete expense"
                >
                    <Trash2 className="w-4 h-4" />
                </button>
            )}
        </div>
    );
}

function DebtRow({ debt, currentUserId }) {
    const isIPaying = debt.from === currentUserId;
    return (
        <div className={`flex items-center gap-3 p-3 rounded-xl border
                         ${isIPaying
                             ? 'bg-red-900/20 border-red-800/30'
                             : 'bg-emerald-900/20 border-emerald-800/30'}`}>
            <Avatar profile={isIPaying ? debt.toProfile : debt.fromProfile} size="sm" />
            <div className="flex-1 min-w-0">
                <p className="text-white text-sm font-medium">
                    {isIPaying
                        ? `You owe ${debt.toProfile?.full_name}`
                        : `${debt.fromProfile?.full_name} owes you`}
                </p>
            </div>
            <span className={`font-bold text-sm ${isIPaying ? 'text-red-400' : 'text-emerald-400'}`}>
                ₹{debt.amount.toFixed(2)}
            </span>
        </div>
    );
}

export default function GroupDetail() {
    const { id }      = useParams();
    const { user }    = useAuth();
    const navigate    = useNavigate();

    const [group,       setGroup]       = useState(null);
    const [expenses,    setExpenses]    = useState([]);
    const [balances,    setBalances]    = useState(null);
    const [settlements, setSettlements] = useState([]);
    const [loading,     setLoading]     = useState(true);
    const [error,       setError]       = useState('');
    const [activeTab,   setActiveTab]   = useState('expenses');

    // Modals
    const [showInvite,     setShowInvite]     = useState(false);
    const [showSettle,     setShowSettle]     = useState(false);
    const [inviteEmail,    setInviteEmail]    = useState('');
    const [inviteLoading,  setInviteLoading]  = useState(false);
    const [inviteError,    setInviteError]    = useState('');
    const [settlePayee,    setSettlePayee]    = useState('');
    const [settleAmount,   setSettleAmount]   = useState('');
    const [settleLoading,  setSettleLoading]  = useState(false);
    const [settleError,    setSettleError]    = useState('');

    const loadData = useCallback(async () => {
        try {
            setLoading(true);
            const [groupRes, expensesRes, balancesRes, settlementsRes] = await Promise.all([
                api.get(`/api/groups/${id}`),
                api.get(`/api/expenses?group_id=${id}`),
                api.get(`/api/groups/${id}/balances`),
                api.get(`/api/settlements?group_id=${id}`),
            ]);
            setGroup(groupRes.data);
            setExpenses(expensesRes.data.expenses || []);
            setBalances(balancesRes.data);
            setSettlements(settlementsRes.data);
        } catch (err) {
            setError(err.response?.data?.error || 'Failed to load group data');
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => { loadData(); }, [loadData]);

    // Realtime subscription for expenses and settlements
    useEffect(() => {
        const channel = supabase
            .channel(`group-${id}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses',    filter: `group_id=eq.${id}` }, loadData)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'settlements', filter: `group_id=eq.${id}` }, loadData)
            .subscribe();

        return () => supabase.removeChannel(channel);
    }, [id, loadData]);

    async function handleDeleteExpense(expenseId) {
        if (!confirm('Delete this expense?')) return;
        try {
            await api.delete(`/api/expenses/${expenseId}`);
            setExpenses(prev => prev.filter(e => e.id !== expenseId));
            loadData(); // reload balances
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to delete expense');
        }
    }

    async function handleInvite(e) {
        e.preventDefault();
        setInviteError('');
        setInviteLoading(true);
        try {
            await api.post(`/api/groups/${id}/members`, { email: inviteEmail });
            setInviteEmail('');
            setShowInvite(false);
            loadData();
        } catch (err) {
            setInviteError(err.response?.data?.error || 'Failed to invite member');
        } finally {
            setInviteLoading(false);
        }
    }

    async function handleSettle(e) {
        e.preventDefault();
        setSettleError('');
        if (!settlePayee || !settleAmount) {
            setSettleError('Please fill all fields');
            return;
        }
        setSettleLoading(true);
        try {
            await api.post('/api/settlements', {
                group_id: id,
                payee_id: settlePayee,
                amount:   Number(settleAmount),
            });
            setShowSettle(false);
            setSettlePayee('');
            setSettleAmount('');
            loadData();
        } catch (err) {
            setSettleError(err.response?.data?.error || 'Failed to record settlement');
        } finally {
            setSettleLoading(false);
        }
    }

    if (loading) return <PageLoader message="Loading group details…" />;
    if (!group)  return (
        <div className="text-center py-16">
            <ErrorAlert message={error} onRetry={loadData} />
        </div>
    );

    const members      = group.group_members?.map(m => m.profiles) ?? [];
    const otherMembers = members.filter(m => m.id !== user.id);
    const myBalance    = balances?.members?.find(m => m.id === user.id);
    const myDebts      = balances?.simplifiedDebts?.filter(d => d.from === user.id || d.to === user.id) ?? [];

    const TABS = ['expenses', 'balances', 'settlements'];

    return (
        <div className="animate-fade-in">
            {/* Back */}
            <button
                onClick={() => navigate('/dashboard')}
                className="flex items-center gap-2 text-white/50 hover:text-white
                           text-sm mb-6 transition-colors group"
            >
                <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
                Dashboard
            </button>

            {/* Group header */}
            <div className="glass-card p-6 mb-6 flex flex-col sm:flex-row sm:items-center gap-5">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-brand-600 to-violet-700
                                flex items-center justify-center text-3xl shadow-glow flex-shrink-0">
                    {({ home:'🏠', trip:'✈️', couple:'💑', other:'👥' })[group.category] || '👥'}
                </div>

                <div className="flex-1 min-w-0">
                    <h1 className="text-2xl font-bold text-white">{group.name}</h1>
                    {group.description && (
                        <p className="text-white/50 text-sm mt-0.5">{group.description}</p>
                    )}
                    <div className="flex items-center gap-3 mt-2 flex-wrap">
                        <span className="badge-purple capitalize">{group.category}</span>
                        <span className="text-white/40 text-xs flex items-center gap-1">
                            <Users className="w-3.5 h-3.5 inline" />
                            {members.length} member{members.length !== 1 ? 's' : ''}
                        </span>
                    </div>
                </div>

                {/* Members avatars */}
                <div className="flex -space-x-2">
                    {members.slice(0, 5).map(m => (
                        <Avatar key={m.id} profile={m} size="sm"
                                className="ring-2 ring-surface-card" />
                    ))}
                    {members.length > 5 && (
                        <div className="w-8 h-8 rounded-full bg-surface-muted border-2 border-surface-card
                                        flex items-center justify-center text-xs text-white/50">
                            +{members.length - 5}
                        </div>
                    )}
                </div>

                {/* Actions */}
                <div className="flex gap-2 flex-shrink-0">
                    {group.currentUserRole === 'admin' && (
                        <button
                            id="invite-member-btn"
                            onClick={() => setShowInvite(true)}
                            className="btn-secondary py-2 px-3"
                            title="Invite member"
                        >
                            <UserPlus className="w-4 h-4" />
                            <span className="hidden sm:block">Invite</span>
                        </button>
                    )}
                    <Link to={`/groups/${id}/add-expense`} className="btn-primary py-2 px-3">
                        <Plus className="w-4 h-4" />
                        <span className="hidden sm:block">Add Expense</span>
                    </Link>
                </div>
            </div>

            {/* My balance summary */}
            {myBalance && (
                <div className="grid grid-cols-3 gap-4 mb-6">
                    <div className="glass-card p-4 text-center">
                        <p className="text-xs text-white/40 mb-1">Total Paid</p>
                        <p className="text-xl font-bold text-white">
                            ₹{expenses.filter(e => e.paid_by === user.id)
                                      .reduce((a, e) => a + Number(e.total_amount), 0).toFixed(2)}
                        </p>
                    </div>
                    <div className={`glass-card p-4 text-center ${myBalance.netBalance >= 0
                                     ? 'border-emerald-700/30' : 'border-red-700/30'}`}>
                        <p className="text-xs text-white/40 mb-1">Net Balance</p>
                        <p className={`text-xl font-bold ${myBalance.netBalance >= 0
                                      ? 'text-emerald-400' : 'text-red-400'}`}>
                            {myBalance.netBalance >= 0 ? '+' : '-'}
                            ₹{Math.abs(myBalance.netBalance).toFixed(2)}
                        </p>
                    </div>
                    <button
                        id="settle-up-btn"
                        onClick={() => setShowSettle(true)}
                        className="glass-card p-4 text-center hover:border-brand-600/50
                                   hover:shadow-glow transition-all duration-200 cursor-pointer"
                    >
                        <ArrowRightLeft className="w-5 h-5 text-brand-400 mx-auto mb-1" />
                        <p className="text-sm font-semibold text-white">Settle Up</p>
                    </button>
                </div>
            )}

            {/* Tabs */}
            <div className="flex gap-1 p-1 bg-surface-muted rounded-xl mb-6 w-fit">
                {TABS.map(tab => (
                    <button
                        key={tab}
                        id={`tab-${tab}`}
                        onClick={() => setActiveTab(tab)}
                        className={`px-5 py-2 text-sm font-semibold rounded-lg transition-all duration-200 capitalize
                                    ${activeTab === tab
                                        ? 'bg-brand-600 text-white shadow-glow'
                                        : 'text-white/50 hover:text-white'}`}
                    >
                        {tab}
                    </button>
                ))}
            </div>

            {/* Tab: Expenses */}
            {activeTab === 'expenses' && (
                <div className="glass-card animate-fade-in">
                    {expenses.length === 0 ? (
                        <EmptyState
                            icon={Receipt}
                            title="No expenses yet"
                            description="Add the first expense to start tracking."
                            action={
                                <Link to={`/groups/${id}/add-expense`} className="btn-primary">
                                    <Plus className="w-4 h-4" /> Add Expense
                                </Link>
                            }
                        />
                    ) : (
                        <div className="divide-y divide-surface-border">
                            {expenses.map(exp => (
                                <ExpenseRow
                                    key={exp.id}
                                    expense={exp}
                                    currentUserId={user.id}
                                    onDelete={handleDeleteExpense}
                                />
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Tab: Balances */}
            {activeTab === 'balances' && balances && (
                <div className="space-y-6 animate-fade-in">
                    {/* Member balances */}
                    <div className="glass-card p-5">
                        <h3 className="section-label">Member Balances</h3>
                        <div className="space-y-3">
                            {balances.members?.map(m => (
                                <div key={m.id} className="flex items-center gap-3">
                                    <Avatar profile={m} size="sm" />
                                    <div className="flex-1 min-w-0">
                                        <p className="text-white text-sm font-medium truncate">{m.full_name}</p>
                                        <p className="text-white/40 text-xs">{m.email}</p>
                                    </div>
                                    <div className="text-right">
                                        <p className={`text-sm font-bold ${m.netBalance >= 0
                                                       ? 'text-emerald-400' : 'text-red-400'}`}>
                                            {m.netBalance >= 0 ? '+' : ''}₹{m.netBalance.toFixed(2)}
                                        </p>
                                        <p className="text-xs text-white/30">net</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Simplified debts */}
                    <div className="glass-card p-5">
                        <h3 className="section-label">Suggested Settlements</h3>
                        {balances.simplifiedDebts?.length === 0 ? (
                            <p className="text-white/40 text-sm text-center py-6">
                                🎉 All settled up!
                            </p>
                        ) : (
                            <div className="space-y-2">
                                {balances.simplifiedDebts.map((d, i) => (
                                    <DebtRow key={i} debt={d} currentUserId={user.id} />
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Tab: Settlements */}
            {activeTab === 'settlements' && (
                <div className="glass-card animate-fade-in">
                    {settlements.length === 0 ? (
                        <EmptyState
                            icon={Wallet}
                            title="No settlements yet"
                            description="Record a payment when someone settles their debt."
                            action={
                                <button onClick={() => setShowSettle(true)} className="btn-primary">
                                    <ArrowRightLeft className="w-4 h-4" /> Record Settlement
                                </button>
                            }
                        />
                    ) : (
                        <div className="divide-y divide-surface-border">
                            {settlements.map(s => (
                                <div key={s.id} className="flex items-center gap-4 p-4">
                                    <div className="w-10 h-10 rounded-xl bg-emerald-900/30 border border-emerald-800/30
                                                    flex items-center justify-center text-lg flex-shrink-0">
                                        💰
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-white text-sm font-medium">
                                            {s.payer?.full_name} → {s.payee?.full_name}
                                        </p>
                                        <p className="text-white/40 text-xs mt-0.5">
                                            {new Date(s.settled_at).toLocaleDateString('en-US', {
                                                month: 'short', day: 'numeric', year: 'numeric'
                                            })}
                                            {s.notes && ` · ${s.notes}`}
                                        </p>
                                    </div>
                                    <p className="text-emerald-400 font-bold text-sm">
                                        ₹{Number(s.amount).toFixed(2)}
                                    </p>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Invite member modal */}
            <Modal isOpen={showInvite} onClose={() => setShowInvite(false)} title="Invite Member" size="sm">
                <form onSubmit={handleInvite} className="space-y-4">
                    <ErrorAlert message={inviteError} />
                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">
                            Member's Email
                        </label>
                        <input
                            id="invite-email-input"
                            type="email"
                            className="input-field"
                            placeholder="friend@example.com"
                            value={inviteEmail}
                            onChange={e => setInviteEmail(e.target.value)}
                            required
                            autoFocus
                        />
                        <p className="text-xs text-white/30 mt-1.5">
                            The user must already have a SplitWise account.
                        </p>
                    </div>
                    <div className="flex gap-3">
                        <button type="button" onClick={() => setShowInvite(false)} className="btn-secondary flex-1 justify-center">
                            Cancel
                        </button>
                        <button id="invite-submit-btn" type="submit" disabled={inviteLoading} className="btn-primary flex-1 justify-center">
                            {inviteLoading ? <LoadingSpinner size="sm" /> : 'Invite'}
                        </button>
                    </div>
                </form>
            </Modal>

            {/* Settle up modal */}
            <Modal isOpen={showSettle} onClose={() => setShowSettle(false)} title="Record Settlement" size="sm">
                <form onSubmit={handleSettle} className="space-y-4">
                    <ErrorAlert message={settleError} />
                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">
                            Paying to
                        </label>
                        <select
                            id="settle-payee-select"
                            className="select-field"
                            value={settlePayee}
                            onChange={e => setSettlePayee(e.target.value)}
                            required
                        >
                            <option value="">Select member…</option>
                            {otherMembers.map(m => (
                                <option key={m.id} value={m.id}>{m.full_name}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">
                            Amount
                        </label>
                        <input
                            id="settle-amount-input"
                            type="number"
                            step="0.01"
                            min="0.01"
                            className="input-field"
                            placeholder="0.00"
                            value={settleAmount}
                            onChange={e => setSettleAmount(e.target.value)}
                            required
                        />
                    </div>
                    <div className="flex gap-3">
                        <button type="button" onClick={() => setShowSettle(false)} className="btn-secondary flex-1 justify-center">
                            Cancel
                        </button>
                        <button id="settle-submit-btn" type="submit" disabled={settleLoading} className="btn-primary flex-1 justify-center">
                            {settleLoading ? <LoadingSpinner size="sm" /> : 'Record Payment'}
                        </button>
                    </div>
                </form>
            </Modal>
        </div>
    );
}
