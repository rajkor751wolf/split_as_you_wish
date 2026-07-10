import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { LayoutDashboard, ArrowRightLeft, CreditCard, Target, Handshake } from 'lucide-react';

const tabs = [
    { name: 'Dashboard', path: '/finance', icon: LayoutDashboard, exact: true },
    { name: 'Transactions', path: '/finance/transactions', icon: ArrowRightLeft },
    { name: 'Accounts', path: '/finance/accounts', icon: CreditCard },
    { name: 'Budgets', path: '/finance/budgets', icon: Target },
    { name: 'Lend/Borrow', path: '/finance/lend-borrow', icon: Handshake },
];

export default function FinanceLayout() {
    const location = useLocation();

    return (
        <div className="space-y-6">
            {/* Finance Tabs */}
            <div className="glass-card p-2 flex overflow-x-auto scrollbar-hide gap-2 border-brand-700/30">
                {tabs.map((tab) => {
                    const isActive = tab.exact 
                        ? location.pathname === tab.path 
                        : location.pathname.startsWith(tab.path);
                        
                    return (
                        <NavLink
                            key={tab.path}
                            to={tab.path}
                            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold whitespace-nowrap transition-all duration-200
                                ${isActive 
                                    ? 'bg-brand-600 text-white shadow-glow' 
                                    : 'text-white/50 hover:bg-surface-muted hover:text-white'}`}
                        >
                            <tab.icon className="w-4 h-4" />
                            {tab.name}
                        </NavLink>
                    );
                })}
            </div>

            {/* Sub-page content */}
            <div className="animate-fade-in">
                <Outlet />
            </div>
        </div>
    );
}
