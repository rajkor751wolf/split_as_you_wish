import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
    LayoutDashboard, Users, LogOut, Menu, X,
    Wallet, ChevronDown, User, Receipt, CreditCard, PieChart, ArrowRightLeft
} from 'lucide-react';
import { useState } from 'react';

const navLinks = [
    { to: '/dashboard',      label: 'Dashboard',      icon: LayoutDashboard },
    { to: '/transactions',   label: 'Transactions',   icon: Receipt },
    { to: '/accounts',       label: 'Accounts',       icon: CreditCard },
    { to: '/budgets',        label: 'Budgets',        icon: PieChart },
    { to: '/lend-borrow',    label: 'Lend/Borrow',    icon: ArrowRightLeft },
    { to: '/groups',         label: 'Split Expenses', icon: Users },
];

export default function Navbar() {
    const { user, profile, signOut } = useAuth();
    const navigate  = useNavigate();
    const location  = useLocation();
    const [open, setOpen]         = useState(false);   // mobile menu
    const [dropOpen, setDropOpen] = useState(false);   // user dropdown

    async function handleSignOut() {
        await signOut();
        navigate('/');
    }

    const avatar = profile?.avatar_url;
    const name   = profile?.full_name || user?.email || 'User';
    const initials = name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);

    return (
        <header className="sticky top-0 z-50 border-b border-surface-border bg-surface/80 backdrop-blur-md">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex h-16 items-center justify-between">

                    {/* Logo */}
                    <Link to="/dashboard" className="flex items-center gap-2.5 group">
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-brand-500 to-violet-600
                                        flex items-center justify-center shadow-glow
                                        group-hover:shadow-glow-lg transition-all duration-200">
                            <Wallet className="w-5 h-5 text-white" />
                        </div>
                        <span className="text-lg font-bold text-gradient hidden sm:block">
                            SplitWise
                        </span>
                    </Link>

                    {/* Desktop nav */}
                    {user && (
                        <nav className="hidden md:flex items-center gap-1">
                            {navLinks.map(({ to, label, icon: Icon }) => {
                                const active = location.pathname.startsWith(to);
                                return (
                                    <Link
                                        key={to}
                                        to={to}
                                        className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium
                                                    transition-all duration-200
                                                    ${active
                                                        ? 'bg-brand-800/60 text-brand-300 shadow-glow'
                                                        : 'text-white/60 hover:text-white hover:bg-surface-muted'}`}
                                    >
                                        <Icon className="w-4 h-4" />
                                        {label}
                                    </Link>
                                );
                            })}
                        </nav>
                    )}

                    {/* Right: user menu */}
                    {user ? (
                        <div className="flex items-center gap-3">
                            {/* User dropdown */}
                            <div className="relative">
                                <button
                                    onClick={() => setDropOpen(v => !v)}
                                    className="flex items-center gap-2.5 px-3 py-1.5
                                               bg-surface-muted hover:bg-surface-border
                                               border border-surface-border rounded-xl
                                               transition-all duration-200 text-sm"
                                    id="user-menu-btn"
                                >
                                    {avatar ? (
                                        <img src={avatar} alt={name} className="w-7 h-7 rounded-full object-cover" />
                                    ) : (
                                        <div className="w-7 h-7 rounded-full bg-brand-700 flex items-center justify-center
                                                        text-xs font-bold text-white">
                                            {initials}
                                        </div>
                                    )}
                                    <span className="hidden sm:block text-white/80 font-medium max-w-[120px] truncate">
                                        {name}
                                    </span>
                                    <ChevronDown className={`w-4 h-4 text-white/40 transition-transform duration-200
                                                              ${dropOpen ? 'rotate-180' : ''}`} />
                                </button>

                                {dropOpen && (
                                    <div className="absolute right-0 mt-2 w-52 glass-card shadow-glass py-2 animate-scale-in"
                                         onClick={() => setDropOpen(false)}>
                                        <div className="px-4 py-2 border-b border-surface-border mb-1">
                                            <p className="text-xs text-white/40">Signed in as</p>
                                            <p className="text-sm text-white font-medium truncate">{user.email}</p>
                                        </div>
                                        <Link
                                            to="/profile"
                                            className="flex items-center gap-3 px-4 py-2 text-sm text-white/70
                                                       hover:text-white hover:bg-surface-muted transition-colors"
                                        >
                                            <User className="w-4 h-4" /> Profile
                                        </Link>
                                        <button
                                            onClick={handleSignOut}
                                            id="signout-btn"
                                            className="flex items-center gap-3 w-full px-4 py-2 text-sm
                                                       text-red-400 hover:text-red-300 hover:bg-red-900/20
                                                       transition-colors text-left"
                                        >
                                            <LogOut className="w-4 h-4" /> Sign out
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* Mobile menu toggle */}
                            <button
                                className="md:hidden p-2 rounded-xl hover:bg-surface-muted transition-colors"
                                onClick={() => setOpen(v => !v)}
                                aria-label="Toggle menu"
                            >
                                {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                            </button>
                        </div>
                    ) : (
                        <div className="flex items-center gap-3">
                            <Link to="/" className="btn-secondary text-sm py-2">Sign in</Link>
                        </div>
                    )}
                </div>

                {/* Mobile nav */}
                {open && user && (
                    <nav className="md:hidden py-3 border-t border-surface-border animate-slide-down">
                        {navLinks.map(({ to, label, icon: Icon }) => {
                            const active = location.pathname.startsWith(to);
                            return (
                                <Link
                                    key={to}
                                    to={to}
                                    onClick={() => setOpen(false)}
                                    className={`flex items-center gap-3 px-4 py-3 rounded-xl mb-1 text-sm font-medium
                                                transition-all
                                                ${active
                                                    ? 'bg-brand-800/60 text-brand-300'
                                                    : 'text-white/60 hover:text-white hover:bg-surface-muted'}`}
                                >
                                    <Icon className="w-4 h-4" />
                                    {label}
                                </Link>
                            );
                        })}
                    </nav>
                )}
            </div>
        </header>
    );
}
