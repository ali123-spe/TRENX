/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        bg: {
          canvas: '#090A0F',
          surface: '#101218',
          elevated: '#161922',
          hover: '#1C202B',
        },
        border: {
          subtle: '#1F2430',
          strong: '#2E3545',
        },
        accent: {
          primary: '#6366F1',
          hover: '#4F46E5',
          muted: 'rgba(99, 102, 241, 0.14)',
        },
      },
    },
  },
  plugins: [],
};
