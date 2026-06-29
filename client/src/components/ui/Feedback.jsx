import { Loader2 } from 'lucide-react';

/**
 * Toast-style toast notification component.
 * For quick inline alerts and loading spinners.
 */
export function LoadingSpinner({ size = 'md', className = '' }) {
    const sz = { sm: 'w-4 h-4', md: 'w-6 h-6', lg: 'w-8 h-8' }[size] || 'w-6 h-6';
    return <Loader2 className={`animate-spin text-brand-400 ${sz} ${className}`} />;
}

/**
 * Full-page centered loader.
 */
export function PageLoader({ message = 'Loading…' }) {
    return (
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
            <LoadingSpinner size="lg" />
            <p className="text-white/50 text-sm">{message}</p>
        </div>
    );
}

/**
 * Inline error alert.
 */
export function ErrorAlert({ message, onRetry }) {
    if (!message) return null;
    return (
        <div className="flex items-start gap-3 p-4 bg-red-900/30 border border-red-800/50
                        rounded-xl text-sm text-red-300 animate-fade-in">
            <span className="flex-1">{message}</span>
            {onRetry && (
                <button
                    onClick={onRetry}
                    className="text-red-400 hover:text-red-200 underline text-xs"
                >
                    Retry
                </button>
            )}
        </div>
    );
}

/**
 * Empty state placeholder.
 */
export function EmptyState({ icon: Icon, title, description, action }) {
    return (
        <div className="flex flex-col items-center justify-center py-16 gap-4 text-center">
            {Icon && (
                <div className="w-16 h-16 rounded-2xl bg-surface-muted border border-surface-border
                                flex items-center justify-center">
                    <Icon className="w-8 h-8 text-white/20" />
                </div>
            )}
            <div>
                <h3 className="text-white/70 font-semibold">{title}</h3>
                {description && <p className="text-white/40 text-sm mt-1">{description}</p>}
            </div>
            {action}
        </div>
    );
}
