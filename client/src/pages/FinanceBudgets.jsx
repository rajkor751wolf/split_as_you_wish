import { useEffect, useState, useCallback } from 'react';
import api from '../lib/api';
import { callGemini } from '../lib/gemini';
import Modal from '../components/ui/Modal';
import { PageLoader, ErrorAlert, LoadingSpinner } from '../components/ui/Feedback';
import { Plus, Sparkles, Bot, AlertCircle, Target } from 'lucide-react';

const CATEGORIES = ['Food', 'Rent', 'Salary', 'Entertainment', 'Utilities', 'Transportation', 'Shopping', 'Other'];

const formatCurrency = (val) => '₹' + Number(val || 0).toLocaleString('en-IN');

export default function FinanceBudgets() {
    const [budgets, setBudgets]           = useState([]);
    const [transactions, setTransactions] = useState([]);
    const [loading, setLoading]           = useState(true);
    const [error, setError]               = useState('');

    // AI
    const [budgetAdvice, setBudgetAdvice] = useState('');
    const [isAnalyzing, setIsAnalyzing]   = useState(false);

    // Modal
    const [showModal, setShowModal] = useState(false);
    const [category, setCategory]   = useState(CATEGORIES[0]);
    const [limit, setLimit]         = useState('');
    const [saving, setSaving]       = useState(false);
    const [formError, setFormError] = useState('');

    const loadData = useCallback(async () => {
        try {
            setLoading(true);
            const [budRes, txRes] = await Promise.all([
                api.get('/api/personal/budgets'),
                api.get('/api/personal/transactions'),
            ]);
            setBudgets(budRes.data || []);
            setTransactions(txRes.data || []);
        } catch (err) {
            setError(err.response?.data?.error || 'Failed to load budgets');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { loadData(); }, [loadData]);

    // Compute spending per category
    const spent = {};
    transactions.filter(t => t.type === 'debit').forEach(tx => {
        spent[tx.category] = (spent[tx.category] || 0) + Number(tx.amount);
    });

    const getSmartAdvice = async () => {
        setIsAnalyzing(true);
        const budgetData = budgets.map(b => ({ category: b.category, limit: b.monthly_limit }));
        const prompt = `User Budgets: ${JSON.stringify(budgetData)}. Current Spending: ${JSON.stringify(spent)}. Provide a 2-sentence financial advice about budget management. No markdown.`;
        const response = await callGemini(prompt);
        setBudgetAdvice(response || 'AI is resting. Try again later!');
        setIsAnalyzing(false);
    };

    const handleAdd = async (e) => {
        e.preventDefault();
        setFormError('');
        if (!limit || Number(limit) <= 0) return setFormError('Enter a valid limit');

        setSaving(true);
        try {
            await api.post('/api/personal/budgets', {
                category,
                monthly_limit: Number(limit),
            });
            setShowModal(false);
            setLimit('');
            loadData();
        } catch (err) {
            setFormError(err.response?.data?.error || 'Failed to save budget');
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <PageLoader message="Loading budgets…" />;

    return (
        <div className="animate-fade-in space-y-6">
            {error && <ErrorAlert message={error} onRetry={loadData} />}

            <div className="flex items-center justify-between">
                <h1 className="text-2xl font-bold text-white">Budgets</h1>
                <button
                    onClick={getSmartAdvice}
                    disabled={isAnalyzing}
                    className="btn-secondary"
                >
                    {isAnalyzing ? <LoadingSpinner size="sm" /> : <Sparkles className="w-4 h-4 text-amber-400" />}
                    Smart Review
                </button>
            </div>

            {/* AI Advice Card */}
            {budgetAdvice && (
                <div className="glass-card p-5 border-brand-700/30">
                    <div className="flex gap-4">
                        <Bot className="w-7 h-7 text-brand-400 flex-shrink-0 mt-0.5" />
                        <div>
                            <h3 className="text-white font-bold text-sm mb-1">AI Budget Analysis</h3>
                            <p className="text-white/50 text-sm leading-relaxed">{budgetAdvice}</p>
                        </div>
                    </div>
                </div>
            )}

            {/* Budget Cards */}
            <div className="space-y-4">
                {budgets.map(b => {
                    const amountSpent = spent[b.category] || 0;
                    const lim = Number(b.monthly_limit);
                    const percentage = Math.min((amountSpent / lim) * 100, 100);
                    const isOver = amountSpent > lim;
                    const isWarning = percentage >= 80 && !isOver;

                    let barColor = 'bg-brand-500';
                    if (isWarning) barColor = 'bg-amber-500';
                    if (isOver) barColor = 'bg-red-500';

                    return (
                        <div key={b.id} className="glass-card p-5 relative overflow-hidden">
                            {isOver && (
                                <div className="absolute top-4 right-4 flex items-center gap-1 px-2 py-1
                                               rounded-lg bg-red-900/30 border border-red-800/30">
                                    <AlertCircle className="w-3 h-3 text-red-400" />
                                    <span className="text-red-400 text-[10px] font-bold">Over limit</span>
                                </div>
                            )}

                            <h3 className="text-white font-bold text-lg">{b.category}</h3>
                            <p className="text-white/50 text-sm mt-1 mb-5">
                                {formatCurrency(amountSpent)} / {formatCurrency(lim)}
                            </p>

                            {/* Progress bar */}
                            <div className="w-full h-3 bg-surface-muted rounded-full overflow-hidden mb-3">
                                <div
                                    className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                                    style={{ width: `${percentage}%` }}
                                />
                            </div>

                            <div className="flex justify-between items-center">
                                <span className={`text-sm font-bold ${isOver ? 'text-red-400' : 'text-white/50'}`}>
                                    {percentage.toFixed(0)}% Used
                                </span>
                                <span className="text-sm font-bold text-white/30">
                                    {formatCurrency(Math.max(lim - amountSpent, 0))} Left
                                </span>
                            </div>
                        </div>
                    );
                })}

                {/* Add Budget Card */}
                <button
                    onClick={() => setShowModal(true)}
                    className="w-full p-8 rounded-2xl border-2 border-dashed border-surface-border
                               bg-surface-muted/30 hover:bg-surface-muted/50 hover:border-brand-700/50
                               transition-all flex flex-col items-center gap-3"
                >
                    <div className="w-12 h-12 rounded-full bg-surface-card border border-surface-border
                                    flex items-center justify-center">
                        <Plus className="w-6 h-6 text-white/30" />
                    </div>
                    <span className="text-white/40 font-bold">Create New Budget</span>
                </button>
            </div>

            {/* Add Budget Modal */}
            <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="Set Budget" size="sm">
                <form onSubmit={handleAdd} className="space-y-5">
                    <ErrorAlert message={formError} />

                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">Category</label>
                        <div className="flex flex-wrap gap-2">
                            {CATEGORIES.map(c => (
                                <button
                                    key={c}
                                    type="button"
                                    onClick={() => setCategory(c)}
                                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all
                                                ${category === c
                                                    ? 'bg-brand-600 text-white'
                                                    : 'bg-surface-muted text-white/40 border border-surface-border'}`}
                                >
                                    {c}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">Monthly Limit (₹)</label>
                        <input
                            type="number" step="0.01" min="1"
                            className="input-field"
                            placeholder="0.00"
                            value={limit}
                            onChange={e => setLimit(e.target.value)}
                            required
                        />
                    </div>

                    <div className="flex gap-3">
                        <button type="button" onClick={() => setShowModal(false)} className="btn-secondary flex-1 justify-center">
                            Cancel
                        </button>
                        <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center">
                            {saving ? <LoadingSpinner size="sm" /> : 'Save Budget'}
                        </button>
                    </div>
                </form>
            </Modal>
        </div>
    );
}
