import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';

/**
 * Reusable modal component.
 *
 * Props:
 *   isOpen    {boolean}
 *   onClose   {function}
 *   title     {string}
 *   children  {ReactNode}
 *   size      {'sm'|'md'|'lg'|'xl'}  default 'md'
 */
export default function Modal({ isOpen, onClose, title, children, size = 'md' }) {
    const overlayRef = useRef(null);

    // Close on Escape key
    useEffect(() => {
        function onKey(e) {
            if (e.key === 'Escape') onClose();
        }
        if (isOpen) document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [isOpen, onClose]);

    // Prevent body scroll when open
    useEffect(() => {
        document.body.style.overflow = isOpen ? 'hidden' : '';
        return () => { document.body.style.overflow = ''; };
    }, [isOpen]);

    if (!isOpen) return null;

    const sizeMap = {
        sm: 'max-w-sm',
        md: 'max-w-lg',
        lg: 'max-w-2xl',
        xl: 'max-w-4xl',
    };

    return (
        <div
            ref={overlayRef}
            onClick={(e) => e.target === overlayRef.current && onClose()}
            className="fixed inset-0 z-50 flex items-center justify-center p-4
                       bg-black/60 backdrop-blur-sm animate-fade-in"
        >
            <div className={`glass-card w-full ${sizeMap[size]} max-h-[90vh]
                             overflow-y-auto animate-scale-in shadow-glass`}>
                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b border-surface-border">
                    <h2 className="text-lg font-bold text-white">{title}</h2>
                    <button
                        onClick={onClose}
                        className="p-2 rounded-xl hover:bg-surface-muted text-white/50
                                   hover:text-white transition-colors"
                        aria-label="Close modal"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Content */}
                <div className="p-6">
                    {children}
                </div>
            </div>
        </div>
    );
}
