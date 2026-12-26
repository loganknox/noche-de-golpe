import { defineConfig } from 'vitest/config';

const game = `127.0.0.1:${Number(process.env.PORT) || 8855}`;

/** `--mode solo` builds the demo: static files that run the match in the page and work from any folder */
export default defineConfig(({ mode }) => ({
  root: 'client',
  base: mode === 'solo' ? './' : '/',
  plugins: mode === 'solo' ? [{
    name: 'demo-texts',
    transformIndexHtml: html => html.replaceAll('Multijugador en el navegador, sin instalar nada.', 'Juega contra bots en el navegador, sin instalar nada.')
      .replace('<meta name="twitter:card" content="summary" />', '<meta property="og:image" content="https://raw.githubusercontent.com/loganknox/noche-de-golpe/main/docs/teams.jpg" />\n  <meta name="twitter:card" content="summary_large_image" />'),
  }] : [],
  build: { outDir: mode === 'solo' ? '../dist-demo' : '../dist', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  server: {
    host: '127.0.0.1', port: 5188, strictPort: true,
    proxy: { '/ws': { target: `ws://${game}`, ws: true }, '/health': `http://${game}` },
  },
  test: { root: '.', include: ['tests/**/*.test.ts'] },
}));
