/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: ['class'],
  theme: {
    extend: {
      colors: {
        night: '#0b1726',
        ink: '#122238',
        sky: '#79bfff',
        mist: '#f4f7fb',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Manrope', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 12px 36px rgba(11, 23, 38, 0.08)',
        lift: '0 18px 50px rgba(11, 23, 38, 0.14)',
      },
    },
  },
  plugins: [],
};
