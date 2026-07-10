import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { callGemini, getGeminiKey, setGeminiKey } from '../lib/gemini';
import { PageLoader, EmptyState, ErrorAlert, LoadingSpinner } from '../components/ui/Feedback';
import Modal from '../components/ui/Modal';
import {
    Wallet, ArrowUpRight, ArrowDownRight, ChevronRight,
    Sparkles, Bot, CreditCard, Settings, Key, TrendingUp
} from 'lucide-react';

const formatCurrency = (val) => '₹' + Number(val || 0).toLocaleString('en-IN');

export default function FinanceDashboard() {
    const { user, profile } = useAuth();
    const [summary, setSummary]         = useState(null);
    const [transactions, setTransactions] = useState([]);
    const [accounts, setAccounts]       = useState([]);
    const [loading, setLoading]         = useState(true);
    const [error, setError]             = useState('');

    // AI
    const [aiInsight, setAiInsight]     = useState('Click "Generate AI Insight" to get personalized financial advice.');
    const [isAnalyzing, setIsAnalyzing] = useState(false);

    // Settings modal
    const [showSettings, setShowSettings] = useState(false);
    const [geminiKey, setGeminiKeyState]  = useState('');

    useEffect(() => {
        setGeminiKeyState(getGeminiKey());
    }, []);

    const loadData = useCallback(async () => {
        try {
            setLoading(true);
            const [summaryRes, txRes, accRes] = await Promise.all([
                api.get('/api/personal/summary'),
                api.get('/api/personal/transactions'),
                api.get('/api/personal/accounts'),
            ]);
            setSummary(summaryRes.data);
            setTransactions(txRes.data || []);
            setAccounts(accRes.data || []);
        } catch (err) {
            setError(err.response?.data?.error || 'Failed to load data');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { loadData(); }, [loadData]);

    const generateInsight = async () => {
        setIsAnalyzing(true);
        const recentTxs = transactions.slice(0, 5).map(t => `₹${t.amount} on ${t.category}`).join(', ');
        const prompt = `You are a witty financial advisor. The user has total balance ₹${summary?.totalBalance || 0}, income ₹${summary?.totalIncome || 0}, expenses ₹${summary?.totalExpenses || 0}. Recent: ${recentTxs || 'none'}. Give a short 2-sentence encouraging financial tip. No markdown.`;
        const response = await callGemini(prompt);
        setAiInsight(response);
        setIsAnalyzing(false);
    };

    const saveGeminiKey = () => {
        setGeminiKey(geminiKey);
        setShowSettings(false);
    };

    if (loading) return <PageLoader message="Loading finance data…" />;

    return (
        <div className="animate-fade-in space-y-6">
            {error && <ErrorAlert message={error} onRetry={loadData} />}

            {/* Welcome + Settings */}
            <div className="flex items-center justify-between">
                <div>
                    <p className="text-white/50 text-sm font-medium">Welcome back,</p>
                    <h1 className="text-2xl font-bold text-white">
                        {profile?.full_name || 'User'} 👋
                    </h1>
                    <p className="text-white/40 text-sm mt-0.5">Here's your financial overview for today.</p>
                </div>
                <button
                    onClick={() => setShowSettings(true)}
                    className="btn-secondary py-2 px-3"
                    title="Finance Settings"
                >
                    <Settings className="w-4 h-4" />
                </button>
            </div>

            {/* AI Insight Card */}
            <div className="glass-card p-5 border-brand-700/30">
                <div className="flex gap-4">
                    <div className="w-11 h-11 rounded-xl bg-brand-600 flex items-center justify-center flex-shrink-0 shadow-glow">
                        <Bot className="w-5 h-5 text-white" />
                    </div>
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                            <h3 className="text-white font-bold text-sm">AI Financial Advisor</h3>
                            <Sparkles className="w-4 h-4 text-amber-400" />
                        </div>
                        <p className="text-white/50 text-sm leading-relaxed">{aiInsight}</p>
                        <button
                            onClick={generateInsight}
                            disabled={isAnalyzing}
                            className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-xl
                                       bg-white/5 border border-white/10 text-white text-xs font-bold
                                       hover:bg-white/10 transition-all disabled:opacity-50"
                        >
                            {isAnalyzing ? <LoadingSpinner size="sm" /> : <Sparkles className="w-3.5 h-3.5" />}
                            {isAnalyzing ? 'Analyzing…' : 'Generate AI Insight ✨'}
                        </button>
                    </div>
                </div>
            </div>

            {/* Stats Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {/* Total Balance — hero card */}
                <div className="glass-card p-6 relative overflow-hidden bg-gradient-to-br from-brand-700/50 to-brand-900/50 border-brand-600/30">
                    <Wallet className="absolute -bottom-4 -right-4 w-24 h-24 text-white/5" />
                    <p className="text-white/60 text-xs font-bold uppercase tracking-widest mb-2">Total Balance</p>
                    <p className="text-3xl font-black text-white">{formatCurrency(summary?.totalBalance)}</p>
                </div>

                {/* Income */}
                <div className="glass-card p-5">
                    <div className="w-9 h-9 rounded-xl bg-emerald-900/40 flex items-center justify-center mb-3">
                        <ArrowUpRight className="w-5 h-5 text-emerald-400" />
                    </div>
                    <p className="text-white/40 text-xs font-bold uppercase tracking-wider mb-1">Total Income</p>
                    <p className="text-xl font-black text-emerald-400">{formatCurrency(summary?.totalIncome)}</p>
                </div>

                {/* Expenses */}
                <div className="glass-card p-5">
                    <div className="w-9 h-9 rounded-xl bg-red-900/40 flex items-center justify-center mb-3">
                        <ArrowDownRight className="w-5 h-5 text-red-400" />
                    </div>
                    <p className="text-white/40 text-xs font-bold uppercase tracking-wider mb-1">Total Expenses</p>
                    <p className="text-xl font-black text-red-400">{formatCurrency(summary?.totalExpenses)}</p>
                </div>
            </div>

            {/* Recent Transactions */}
            <div className="glass-card">
                <div className="flex items-center justify-between p-5 border-b border-surface-border">
                    <h2 className="text-white font-bold">Recent Transactions</h2>
                    <Link
                        to="/finance/transactions"
                        className="flex items-center gap-1 text-brand-400 text-sm font-bold hover:text-brand-300 transition-colors"
                    >
                        View All <ChevronRight className="w-4 h-4" />
                    </Link>
                </div>
                {transactions.length === 0 ? (
                    <EmptyState
                        icon={TrendingUp}
                        title="No transactions yet"
                        description="Add an account first, then start logging transactions."
                        action={
                            <Link to="/finance/accounts" className="btn-primary">
                                <CreditCard className="w-4 h-4" /> Add Account
                            </Link>
                        }
                    />
                ) : (
                    <div className="divide-y divide-surface-border">
                        {transactions.slice(0, 5).map(tx => (
                            <div key={tx.id} className="flex items-center gap-4 p-4 hover:bg-surface-muted/50 transition-colors">
                                <div className={`w-10 h-10 rounded-xl flex items-center justify-center
                                                ${tx.type === 'credit' ? 'bg-emerald-900/30' : 'bg-surface-muted'} border border-surface-border`}>
                                    {tx.type === 'credit'
                                        ? <ArrowUpRight className="w-5 h-5 text-emerald-400" />
                                        : <ArrowDownRight className="w-5 h-5 text-white/40" />}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="text-white font-semibold text-sm truncate">{tx.source_dest}</p>
                                    <p className="text-white/40 text-xs mt-0.5">
                                        {tx.category} {tx.personal_accounts?.name ? ` ${tx.personal_accounts.name}` : ''}  {tx.date}
                                    </p>
                                </div>
                                <p className={`font-bold text-sm ${tx.type === 'credit' ? 'text-emerald-400' : 'text-red-400'}`}>
                                    {tx.type === 'credit' ? '+' : '-'}{formatCurrency(tx.amount)}
                                </p>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* My Accounts */}
            {accounts.length > 0 && (
                <div className="glass-card">
                    <div className="flex items-center justify-between p-5 border-b border-surface-border">
                        <h2 className="text-white font-bold">My Accounts</h2>
                        <Link
                            to="/finance/accounts"
                            className="flex items-center gap-1 text-brand-400 text-sm font-bold hover:text-brand-300 transition-colors"
                        >
                            Manage <ChevronRight className="w-4 h-4" />
                        </Link>
                    </div>
                    <div className="divide-y divide-surface-border">
                        {accounts.map(acc => (
                            <div key={acc.id} className="flex items-center gap-4 p-4">
                                <div className="w-10 h-10 rounded-xl bg-brand-800/50 border border-brand-700/30
                                                flex items-center justify-center">
                                    <CreditCard className="w-5 h-5 text-brand-400" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="text-white font-semibold text-sm">{acc.name}</p>
                                    <p className="text-white/40 text-xs">{acc.type}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Settings Modal */}
            <Modal isOpen={showSettings} onClose={() => setShowSettings(false)} title="Finance Settings" size="sm">
                <div className="space-y-4">
                    <div>
                        <label className="flex items-center gap-2 text-xs font-medium text-white/50 mb-1.5">
                            <Key className="w-3.5 h-3.5" /> Gemini API Key
                        </label>
                        <input
                            type="password"
                            className="input-field"
                            placeholder="AIzaSy..."
                            value={geminiKey}
                            onChange={e => setGeminiKeyState(e.target.value)}
                        />
                        <p className="text-xs text-white/30 mt-1.5">
                            Stored only in your browser. Used to power AI insights.
                        </p>
                    </div>
                    <div className="flex gap-3">
                        <button onClick={() => setShowSettings(false)} className="btn-secondary flex-1 justify-center">
                            Cancel
                        </button>
                        <button onClick={saveGeminiKey} className="btn-primary flex-1 justify-center">
                            Save Key
                        </button>
                    </div>
                </div>
            </Modal>
        </div>
    );
}
