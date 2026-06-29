import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Wallet, ArrowRight, Eye, EyeOff, CheckCircle2 } from 'lucide-react';
import { LoadingSpinner } from '../components/ui/Feedback';

const FEATURES = [
    { emoji: '💸', title: 'Split any way',      desc: 'Equal, exact amounts, or by percentage'  },
    { emoji: '⚡',  title: 'Realtime updates',   desc: 'See changes instantly across all devices' },
    { emoji: '🧠', title: 'Smart settlements',  desc: 'Greedy algorithm minimises transactions'  },
    { emoji: '📧', title: 'Email alerts',       desc: 'Get notified when expenses are added'     },
];

export default function LandingPage() {
    const { signIn, signUp } = useAuth();
    const navigate = useNavigate();

    const [mode,      setMode]      = useState('signin');   // 'signin' | 'signup'
    const [email,     setEmail]     = useState('');
    const [password,  setPassword]  = useState('');
    const [fullName,  setFullName]  = useState('');
    const [showPwd,   setShowPwd]   = useState(false);
    const [loading,   setLoading]   = useState(false);
    const [error,     setError]     = useState('');
    const [success,   setSuccess]   = useState('');

    async function handleSubmit(e) {
        e.preventDefault();
        setError('');
        setSuccess('');
        setLoading(true);

        try {
            if (mode === 'signin') {
                await signIn({ email, password });
                navigate('/dashboard');
            } else {
                if (!fullName.trim()) {
                    setError('Please enter your full name');
                    setLoading(false);
                    return;
                }
                if (password.length < 6) {
                    setError('Password must be at least 6 characters');
                    setLoading(false);
                    return;
                }
                await signUp({ email, password, fullName });
                setSuccess('Account created! Check your email to confirm your address, then sign in.');
                setMode('signin');
            }
        } catch (err) {
            setError(err.message || 'Something went wrong. Please try again.');
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="min-h-screen flex flex-col md:flex-row">

            {/* ── Left: Hero ────────────────────────────────────── */}
            <div className="flex-1 flex flex-col justify-center px-8 py-16 lg:px-16
                            bg-hero-gradient relative overflow-hidden">
                {/* Glowing orbs */}
                <div className="absolute top-[-100px] left-[-100px] w-[400px] h-[400px] rounded-full
                                bg-brand-600/20 blur-3xl pointer-events-none" />
                <div className="absolute bottom-[-80px] right-[-60px] w-[300px] h-[300px] rounded-full
                                bg-violet-600/15 blur-3xl pointer-events-none" />

                <div className="relative z-10 max-w-lg">
                    {/* Logo mark */}
                    <div className="flex items-center gap-3 mb-10">
                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-brand-500 to-violet-600
                                        flex items-center justify-center shadow-glow-lg">
                            <Wallet className="w-6 h-6 text-white" />
                        </div>
                        <span className="text-2xl font-bold text-gradient">SplitWise</span>
                    </div>

                    {/* Hero headline */}
                    <h1 className="text-4xl lg:text-5xl font-extrabold leading-tight text-white mb-5">
                        Split expenses <br/>
                        <span className="text-gradient">without the awkward</span> <br/>
                        conversations
                    </h1>

                    <p className="text-white/60 text-lg mb-10 leading-relaxed">
                        Track shared bills with friends, roommates, or travel groups.
                        Settle up in seconds — no drama, no spreadsheets.
                    </p>

                    {/* Features grid */}
                    <div className="grid grid-cols-2 gap-4">
                        {FEATURES.map(f => (
                            <div key={f.title}
                                 className="glass-card p-4 hover-lift cursor-default">
                                <span className="text-2xl mb-2 block">{f.emoji}</span>
                                <p className="text-white font-semibold text-sm">{f.title}</p>
                                <p className="text-white/50 text-xs mt-0.5">{f.desc}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* ── Right: Auth form ──────────────────────────────── */}
            <div className="w-full md:w-[480px] flex items-center justify-center
                            px-8 py-16 bg-surface border-l border-surface-border">
                <div className="w-full max-w-sm animate-slide-up">
                    <h2 className="text-2xl font-bold text-white mb-1">
                        {mode === 'signin' ? 'Welcome back' : 'Create account'}
                    </h2>
                    <p className="text-white/50 text-sm mb-8">
                        {mode === 'signin'
                            ? 'Sign in to view your groups and expenses.'
                            : 'Join SplitWise to start splitting fairly.'}
                    </p>

                    {/* Tab switcher */}
                    <div className="flex gap-1 p-1 bg-surface-muted rounded-xl mb-8">
                        {['signin', 'signup'].map(m => (
                            <button
                                key={m}
                                onClick={() => { setMode(m); setError(''); setSuccess(''); }}
                                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-all duration-200
                                            ${mode === m
                                                ? 'bg-brand-600 text-white shadow-glow'
                                                : 'text-white/50 hover:text-white'}`}
                                id={`tab-${m}`}
                            >
                                {m === 'signin' ? 'Sign in' : 'Sign up'}
                            </button>
                        ))}
                    </div>

                    {/* Feedback */}
                    {error && (
                        <div className="flex items-start gap-2 p-3 bg-red-900/30 border border-red-800/50
                                        rounded-xl text-sm text-red-300 mb-4 animate-fade-in">
                            {error}
                        </div>
                    )}
                    {success && (
                        <div className="flex items-start gap-2 p-3 bg-emerald-900/30 border border-emerald-800/50
                                        rounded-xl text-sm text-emerald-300 mb-4 animate-fade-in">
                            <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" />
                            {success}
                        </div>
                    )}

                    {/* Form */}
                    <form onSubmit={handleSubmit} className="space-y-4">
                        {mode === 'signup' && (
                            <div>
                                <label className="block text-xs font-medium text-white/50 mb-1.5">
                                    Full Name
                                </label>
                                <input
                                    id="full-name-input"
                                    type="text"
                                    autoComplete="name"
                                    className="input-field"
                                    placeholder="Jane Smith"
                                    value={fullName}
                                    onChange={e => setFullName(e.target.value)}
                                    required
                                />
                            </div>
                        )}

                        <div>
                            <label className="block text-xs font-medium text-white/50 mb-1.5">
                                Email address
                            </label>
                            <input
                                id="email-input"
                                type="email"
                                autoComplete="email"
                                className="input-field"
                                placeholder="jane@example.com"
                                value={email}
                                onChange={e => setEmail(e.target.value)}
                                required
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-medium text-white/50 mb-1.5">
                                Password
                            </label>
                            <div className="relative">
                                <input
                                    id="password-input"
                                    type={showPwd ? 'text' : 'password'}
                                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                                    className="input-field pr-12"
                                    placeholder="••••••••"
                                    value={password}
                                    onChange={e => setPassword(e.target.value)}
                                    required
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPwd(v => !v)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40
                                               hover:text-white/70 transition-colors"
                                    aria-label="Toggle password visibility"
                                >
                                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                            </div>
                        </div>

                        <button
                            id="auth-submit-btn"
                            type="submit"
                            disabled={loading}
                            className="btn-primary w-full justify-center mt-2"
                        >
                            {loading ? (
                                <LoadingSpinner size="sm" />
                            ) : (
                                <>
                                    {mode === 'signin' ? 'Sign in' : 'Create account'}
                                    <ArrowRight className="w-4 h-4" />
                                </>
                            )}
                        </button>
                    </form>

                    <p className="text-center text-xs text-white/30 mt-8">
                        By continuing, you agree to our Terms of Service and Privacy Policy.
                    </p>
                </div>
            </div>
        </div>
    );
}
