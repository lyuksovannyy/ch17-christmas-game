import { defineConfig } from 'vitest/config';

// Cross-origin isolation enables SharedArrayBuffer, required by the threaded Fairy-Stockfish build (variants).
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  server: { headers: isolation },
  preview: { headers: isolation },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
