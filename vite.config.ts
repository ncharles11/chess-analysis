import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

/**
 * Cross-origin isolation is only required by the MULTI-threaded Stockfish flavors
 * (SharedArrayBuffer). The default flavor (lite-single) does not need it, so the
 * headers are opt-in: `VITE_CROSS_ORIGIN_ISOLATED=true npm run dev`.
 * Enabling COEP can block third-party images (e.g. Chess.com avatars) — see architecture.md §11.
 */
const crossOriginIsolated = process.env['VITE_CROSS_ORIGIN_ISOLATED'] === 'true';
const isolationHeaders = crossOriginIsolated
  ? {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    }
  : undefined;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@tests': fileURLToPath(new URL('./tests', import.meta.url)),
    },
  },
  server: {
    headers: isolationHeaders,
    // Dev: the SPA and the API share an origin, exactly like behind nginx in docker compose,
    // so the session cookie is first-party and the CSRF Origin check sees localhost:5173.
    proxy: {
      '/api': { target: process.env['API_PROXY_TARGET'] ?? 'http://localhost:3000' },
      // Optional: VITE_OLLAMA_BASE_URL=/ollama talks to a local Ollama without OLLAMA_ORIGINS.
      '/ollama': {
        target: process.env['OLLAMA_PROXY_TARGET'] ?? 'http://localhost:11434',
        rewrite: (path) => path.replace(/^\/ollama/, ''),
        configure: (proxy) => {
          proxy.on('proxyReq', (request) => {
            request.removeHeader('origin');
          });
        },
      },
    },
  },
  preview: { headers: isolationHeaders },
  worker: { format: 'es' },
  // Dev only: pre-bundle the libraries behind React.lazy() (Board3D, EvalGraph). Otherwise Vite
  // discovers them on the first lazy import, re-optimises and RELOADS the page, losing the
  // analysis. Has no effect on the production chunks.
  optimizeDeps: {
    include: [
      'recharts',
      'three',
      '@react-three/fiber',
      '@react-three/drei',
      '@react-three/postprocessing',
      'postprocessing',
    ],
  },
  build: {
    target: 'es2023',
    sourcemap: true,
    // three.js lands in the lazy Board3D chunk via React.lazy(); a manual chunk group
    // would pull shared deps (react) into it and force-preload it — don't add one.
    chunkSizeWarningLimit: 1100,
  },
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/domain/**', 'src/application/**'],
      exclude: ['**/*.test.ts', '**/index.ts'],
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: [
            'src/domain/**/*.test.ts',
            'src/application/**/*.test.ts',
            'src/infrastructure/**/*.test.ts',
            'src/shared/**/*.test.ts',
            'src/state/**/*.test.ts',
            'src/features/**/*.test.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          environment: 'node',
          include: ['tests/integration/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'ui',
          environment: 'jsdom',
          include: ['src/features/**/*.test.tsx', 'src/shared/**/*.test.tsx'],
        },
      },
    ],
  },
});
