/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        bg: 'var(--bg)',
        surface: {
          DEFAULT: 'var(--surface)',
          2: 'var(--surface-2)',
          3: 'var(--surface-3)',
        },
        ink: {
          DEFAULT: 'var(--ink)',
          soft: 'var(--ink-soft)',
          faint: 'var(--ink-faint)',
          ghost: 'var(--ink-ghost)',
        },
        line: {
          DEFAULT: 'var(--border)',
          soft: 'var(--border-2)',
          strong: 'var(--border-strong)',
        },
        accent: {
          DEFAULT: 'var(--accent)',
          600: 'var(--accent-600)',
          soft: 'var(--accent-soft)',
        },
        running: { DEFAULT: 'var(--running)', soft: 'var(--running-soft)' },
        idle: { DEFAULT: 'var(--idle)', soft: 'var(--idle-soft)' },
        charging: { DEFAULT: 'var(--charging)', soft: 'var(--charging-soft)' },
        error: { DEFAULT: 'var(--error)', soft: 'var(--error-soft)' },
        docking: { DEFAULT: 'var(--docking)', soft: 'var(--docking-soft)' },
        warn: 'var(--warn)',
        track: 'var(--track)',
        grid: 'var(--grid)',
        node: 'var(--node-stroke)',
      },
      borderRadius: {
        sm: '6px',
        DEFAULT: '8px',
        md: '9px',
        lg: '13px',
        xl: '18px',
      },
      boxShadow: {
        sm: '0 1px 2px rgba(16,32,64,.06), 0 1px 3px rgba(16,32,64,.05)',
        md: '0 2px 6px rgba(16,32,64,.07), 0 8px 24px rgba(16,32,64,.07)',
        lg: '0 12px 40px rgba(16,32,64,.16)',
        pop: '0 10px 30px rgba(16,32,64,.20)',
      },
      keyframes: {
        blink: { '0%,100%': { opacity: '1' }, '50%': { opacity: '.25' } },
        'dash-flow': { to: { strokeDashoffset: '-1000' } },
        'fade-up': { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'none' } },
        'slide-in': { from: { opacity: '0', transform: 'translateX(10px)' }, to: { opacity: '1', transform: 'none' } },
        'estop-pulse': {
          '0%,100%': { boxShadow: '0 2px 10px rgba(226,61,61,.35)' },
          '50%': { boxShadow: '0 2px 18px rgba(226,61,61,.6)' },
        },
      },
      animation: {
        blink: 'blink 1s steps(2,end) infinite',
        'dash-flow': 'dash-flow 14s linear infinite',
        'fade-up': 'fade-up .35s ease both',
        'slide-in': 'slide-in .25s ease',
        'estop-pulse': 'estop-pulse 2.4s infinite',
      },
    },
  },
  plugins: [],
};
