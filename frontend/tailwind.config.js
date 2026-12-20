/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        ulima: {
          DEFAULT: '#F26522',
          hover: '#D95314',
          tint: '#FFF4ED',
          border: '#FFD6BF',
        },
      },
      boxShadow: {
        card: '0 1px 3px 0 rgba(17, 24, 39, 0.05), 0 1px 2px -1px rgba(17, 24, 39, 0.04)',
        elevated: '0 10px 28px -8px rgba(17, 24, 39, 0.1), 0 4px 10px -4px rgba(17, 24, 39, 0.05)',
        'ulima-glow': '0 8px 20px -6px rgba(242, 101, 34, 0.42)',
      },
    },
  },
  plugins: [],
};
