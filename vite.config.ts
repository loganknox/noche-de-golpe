import { defineConfig } from 'vitest/config';

const game = `127.0.0.1:${Number(process.env.PORT) || 8855}`;

export default defineConfig({
  root: 'client',
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  server: {
    host: '127.0.0.1', port: 5188, strictPort: true,
    proxy: { '/ws': { target: `ws://${game}`, ws: true }, '/health': `http://${game}` },
  },
  test: { root: '.', include: ['tests/**/*.test.ts'] },
});
