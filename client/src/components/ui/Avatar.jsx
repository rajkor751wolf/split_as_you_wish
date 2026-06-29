/**
 * Avatar component.
 * Shows profile image or generated initials with gradient background.
 *
 * Props:
 *   profile   { full_name, avatar_url }
 *   size      {'xs'|'sm'|'md'|'lg'|'xl'}  default 'md'
 *   className additional classes
 */

const sizeConfig = {
    xs: { container: 'w-6 h-6',   text: 'text-[10px]' },
    sm: { container: 'w-8 h-8',   text: 'text-xs'     },
    md: { container: 'w-10 h-10', text: 'text-sm'     },
    lg: { container: 'w-12 h-12', text: 'text-base'   },
    xl: { container: 'w-16 h-16', text: 'text-lg'     },
};

const GRADIENT_COLORS = [
    'from-violet-600 to-purple-700',
    'from-blue-600 to-indigo-700',
    'from-emerald-600 to-teal-700',
    'from-rose-600 to-pink-700',
    'from-amber-600 to-orange-700',
    'from-cyan-600 to-sky-700',
];

function getGradient(name = '') {
    const idx = name.charCodeAt(0) % GRADIENT_COLORS.length;
    return GRADIENT_COLORS[idx] || GRADIENT_COLORS[0];
}

export default function Avatar({ profile, size = 'md', className = '' }) {
    const { container, text } = sizeConfig[size] || sizeConfig.md;
    const name     = profile?.full_name || profile?.email || '?';
    const initials = name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
    const gradient = getGradient(name);

    if (profile?.avatar_url) {
        return (
            <img
                src={profile.avatar_url}
                alt={name}
                className={`${container} rounded-full object-cover flex-shrink-0 ${className}`}
            />
        );
    }

    return (
        <div className={`${container} rounded-full flex-shrink-0 flex items-center justify-center
                         bg-gradient-to-br ${gradient} ${className}`}>
            <span className={`${text} font-bold text-white`}>{initials}</span>
        </div>
    );
}
