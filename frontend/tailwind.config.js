/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        sevaBlue: {
          50: '#EFF6FF',
          100: '#DBEAFE',
          600: '#1D4ED8',
          700: '#1E40AF',
          900: '#0F172A',
        },
        sevaOrange: {
          500: '#F97316',
          600: '#EA580C',
        },
      },
    },
  },
  plugins: [],
};
