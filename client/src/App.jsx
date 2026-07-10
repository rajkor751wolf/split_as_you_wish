import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout              from './components/layout/Layout';
import LandingPage         from './pages/LandingPage';
import Dashboard           from './pages/Dashboard';
import GroupDetail         from './pages/GroupDetail';
import AddExpense          from './pages/AddExpense';
import FinanceDashboard    from './pages/FinanceDashboard';
import FinanceTransactions from './pages/FinanceTransactions';
import FinanceAccounts     from './pages/FinanceAccounts';
import FinanceBudgets      from './pages/FinanceBudgets';
import FinanceLendBorrow   from './pages/FinanceLendBorrow';
import { PageLoader }      from './components/ui/Feedback';

// Protected route wrapper
function ProtectedRoute({ children }) {
    const { user, loading } = useAuth();
    if (loading) return <PageLoader />;
    if (!user)   return <Navigate to="/" replace />;
    return children;
}

// Public route (redirect to dashboard if already signed in)
function PublicRoute({ children }) {
    const { user, loading } = useAuth();
    if (loading) return <PageLoader />;
    if (user)    return <Navigate to="/dashboard" replace />;
    return children;
}

function AppRoutes() {
    return (
        <Routes>
            {/* Public */}
            <Route
                path="/"
                element={<PublicRoute><LandingPage /></PublicRoute>}
            />

            {/* Protected: wrapped in shared Layout (Navbar + content) */}
            <Route
                element={
                    <ProtectedRoute>
                        <Layout />
                    </ProtectedRoute>
                }
            >
                <Route path="dashboard"               element={<FinanceDashboard />} />
                <Route path="transactions"            element={<FinanceTransactions />} />
                <Route path="accounts"                element={<FinanceAccounts />} />
                <Route path="budgets"                 element={<FinanceBudgets />} />
                <Route path="lend-borrow"             element={<FinanceLendBorrow />} />
                <Route path="groups"                  element={<Dashboard />} />
                <Route path="groups/:id"              element={<GroupDetail />} />
                <Route path="groups/:id/add-expense"  element={<AddExpense />} />
            </Route>

            {/* Catch-all */}
            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    );
}

export default function App() {
    return (
        <BrowserRouter>
            <AuthProvider>
                <AppRoutes />
            </AuthProvider>
        </BrowserRouter>
    );
}
