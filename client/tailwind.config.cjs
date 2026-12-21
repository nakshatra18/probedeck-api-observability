module.exports = {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  prefix: 'tw-',
  corePlugins: { preflight: false },
  theme: {
    extend: {
      colors: { sentinel: { ink: '#07111e', panel: '#0d1a29', blue: '#63aaf8' } },
    },
  },
  plugins: [],
};
