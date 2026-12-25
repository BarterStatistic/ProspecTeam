import plugin from 'tailwindcss/plugin';
// Los colores son variables (ver index.css): el tema «Claro» cambia valores, no clases.
const v = (n) => `rgb(var(--${n}) / <alpha-value>)`;
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    // Siete tamaños para toda la app (antes había 27). El menor es de 12 px.
    fontSize: {
      '2xs': ['12px', '16px'],
      xs: ['13px', '18px'],
      sm: ['14px', '20px'],
      base: ['16px', '22px'],
      lg: ['18px', '24px'],
      xl: ['20px', '26px'],
      dato: ['26px', '32px'],
      '2xl': ['26px', '32px'],
      '3xl': ['30px', '36px'],
      '4xl': ['36px', '42px'],
    },
    extend: {
      colors: {
        navy: { 900: v('navy-900'), 800: v('navy-800'), 700: v('navy-700'), 600: v('navy-600'), 500: v('navy-500') },
        gold: { DEFAULT: v('oro'), light: v('oro-claro'), dark: v('oro-oscuro') },
        sky2: { DEFAULT: v('cielo'), light: v('cielo-claro'), dark: v('cielo-oscuro') },
        ink: { DEFAULT: v('ink'), muted: v('ink-muted'), faint: v('ink-faint') },
        state: { success: v('ok'), danger: v('mal'), warning: v('aviso') },
        morado: v('morado'),
        calor: v('calor'),
        // «white» se usa solo en capas y líneas translúcidas.
        white: v('capa'),
        blanco: '#ffffff',
        sobre: '#0D1930',
      },
      textColor: { gold: { DEFAULT: v('oro-texto'), light: v('oro-texto'), dark: v('oro-texto') } },
      fontFamily: {
        sans: ['Figtree', 'Inter', 'system-ui', 'Segoe UI', 'sans-serif'],
        head: ['Urbanist', 'system-ui', 'sans-serif'],
        cifra: ['"DM Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: { card: 'var(--sombra)', glow: '0 0 0 1px rgba(56, 189, 248, 0.15)' },
      keyframes: {
        drift: {
          '0%, 100%': { transform: 'translate(0, 0) scale(1)' },
          '33%': { transform: 'translate(6%, -4%) scale(1.08)' },
          '66%': { transform: 'translate(-5%, 5%) scale(0.94)' },
        },
        fadeIn: { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
      },
      animation: { drift: 'drift 26s ease-in-out infinite', fadeIn: 'fadeIn 0.25s ease-out both' },
    },
  },
  plugins: [plugin(({ addVariant }) => addVariant('tactil', '@media (pointer: coarse)'))],
};
