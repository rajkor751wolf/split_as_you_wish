/** @type {import('tailwindcss').Config} */
export default {
    content: [
        './index.html',
        './src/**/*.{js,jsx,ts,tsx}',
    ],
    darkMode: 'class',
    theme: {
        extend: {
            colors: {
                brand: {
                    50:  '#f5f3ff',
                    100: '#ede9fe',
                    200: '#ddd6fe',
                    300: '#c4b5fd',
                    400: '#a78bfa',
                    500: '#8b5cf6',
                    600: '#7c3aed',
                    700: '#6d28d9',
                    800: '#5b21b6',
                    900: '#4c1d95',
                    950: '#2e1065',
                },
                surface: {
                    DEFAULT: '#0f0f1a',
                    card:    '#16162a',
                    border:  '#2a2a45',
                    muted:   '#1e1e35',
                },
            },
            fontFamily: {
                sans: ['Inter', 'system-ui', 'sans-serif'],
            },
            backgroundImage: {
                'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
                'hero-gradient':   'linear-gradient(135deg, #1a0533 0%, #0f0f1a 50%, #0a1a2e 100%)',
            },
            animation: {
                'fade-in':    'fadeIn 0.4s ease-out',
                'slide-up':   'slideUp 0.4s ease-out',
                'slide-down': 'slideDown 0.3s ease-out',
                'scale-in':   'scaleIn 0.2s ease-out',
                'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
                'shimmer':    'shimmer 2s linear infinite',
            },
            keyframes: {
                fadeIn:    { from: { opacity: 0 },                    to: { opacity: 1 } },
                slideUp:   { from: { opacity: 0, transform: 'translateY(16px)' }, to: { opacity: 1, transform: 'translateY(0)' } },
                slideDown: { from: { opacity: 0, transform: 'translateY(-8px)' }, to: { opacity: 1, transform: 'translateY(0)' } },
                scaleIn:   { from: { opacity: 0, transform: 'scale(0.95)' },      to: { opacity: 1, transform: 'scale(1)' } },
                shimmer:   {
                    '0%':   { backgroundPosition: '-200% 0' },
                    '100%': { backgroundPosition:  '200% 0' },
                },
            },
            boxShadow: {
                glow:       '0 0 20px rgba(139, 92, 246, 0.3)',
                'glow-lg':  '0 0 40px rgba(139, 92, 246, 0.4)',
                glass:      '0 8px 32px rgba(0, 0, 0, 0.4)',
                card:       '0 4px 24px rgba(0, 0, 0, 0.3)',
            },
        },
    },
    plugins: [],
};
