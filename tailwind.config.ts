import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        canvas: '#F6F8F7',
        surface: '#FFFFFF',
        ink: {
          DEFAULT: '#12211D',
          muted: '#52635D',
          subtle: '#7D8E88',
        },
        cerrado: {
          50: '#EEF7F4',
          100: '#D4EAE2',
          200: '#A9D5C6',
          600: '#1B5E4B',
          700: '#154B3C',
          800: '#103A2E',
        },
        ochre: {
          50: '#FCF6EC',
          100: '#F7E7CA',
          500: '#C98A28',
          600: '#B9781D',
          700: '#945E14',
        },
        border: '#E2E8E5',
      },
    },
  },
  plugins: [],
};

export default config;
