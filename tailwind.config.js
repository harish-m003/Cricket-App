/** Colours are CSS variables (see src/global.css), so light/dark is a single switch. */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        bg: token('bg'),
        surface: token('surface'),
        raised: token('raised'),
        line: token('line'),
        ink: token('ink'),
        muted: token('muted'),
        pitch: token('pitch'),
        'on-pitch': token('on-pitch'),
        field: token('field'),
        ball: token('ball'),
        gold: token('gold'),
        sky: token('sky'),
        cream: '#FFFDF2', // brand cream: light page background, and text on dark green in both themes
        // Willow gold. A fill, or text on dark green. Too light for text on cream: use `gold` there.
        accent: '#E9B44C',
        wicket: '#BE232D', // always carries cream text
      },
      // Custom fonts need one family per weight; fontWeight is ignored for them on Android.
      fontFamily: {
        sans: ['Poppins_400Regular'],
        medium: ['Poppins_500Medium'],
        semi: ['Poppins_600SemiBold'],
        display: ['Poppins_600SemiBold'],
        score: ['Poppins_700Bold'],
      },
    },
  },
  plugins: [],
};
