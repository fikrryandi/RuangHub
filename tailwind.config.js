/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        navy: {
          50: '#f0f4f9',
          100: '#dce6f2',
          200: '#bfd2e8',
          300: '#93b4d9',
          400: '#608ec5',
          500: '#3c71b0',
          600: '#2b5893',
          700: '#244777',
          800: '#1f3b62',
          900: '#152946',
          950: '#0b172a',
        },
        gold: {
          50: '#fdf9ec',
          100: '#f9efca',
          200: '#f3dd91',
          300: '#ecc557',
          400: '#e5ad2e',
          500: '#d49219',
          600: '#b67113',
          700: '#915213',
          800: '#784116',
          900: '#653616',
        },
      },
      boxShadow: {
        soft: '0 4px 24px -4px rgba(15, 23, 42, 0.08), 0 2px 8px -2px rgba(15, 23, 42, 0.04)',
        elevated: '0 12px 40px -8px rgba(15, 23, 42, 0.14), 0 4px 14px -4px rgba(15, 23, 42, 0.06)',
        glow: '0 0 24px -4px rgba(16, 185, 129, 0.35)',
      },
    },
  },
  plugins: [],
};
