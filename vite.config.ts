import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'client',
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  server: {
    host: '127.0.0.1', port: 5188, strictPort: true,
    proxy: { '/ws': { target: 'ws://127.0.0.1:8855', ws: true }, '/health': 'http://127.0.0.1:8855' },
  },
  test: { root: '.', include: ['tests/**/*.test.ts'] },
});
