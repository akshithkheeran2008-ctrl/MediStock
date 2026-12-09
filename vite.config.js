import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// https://vitejs.dev/config/
export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    // PWA: installable mobile app. The manifest lives in
    // public/manifest.webmanifest (manifest: false); the plugin precaches
    // the built app shell and runtime-caches Google Fonts so the installed
    // app works offline. autoUpdate = silent update on next launch.
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-stylesheets',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] }
            }
          }
        ]
      }
    })
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    testTimeout: 30000,
    exclude: ['**/node_modules/**', '**/dist/**', '**/e2e/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html', 'lcov'],
      include: ['src/**/*.{js,jsx}'],
      exclude: ['src/main.jsx', 'src/data/**'],
      // Ratchet thresholds based on the measured 2026-12-08 baseline.
      // They prevent regression without pretending the UI is at 95% coverage.
      thresholds: {
        lines: 80,
        functions: 74,
        branches: 67,
        statements: 79
      }
    }
  },
  server: {
    port: 5174
  },
  preview: {
    port: 5174
  },
  build: {
    chunkSizeWarningLimit: 1200,
    // No modulepreload polyfill: every browser in Vite's baseline target
    // (Chrome 64+, Firefox 115+, Safari 17+) supports modulepreload
    // natively, so the polyfill was dead weight in the entry chunk.
    modulePreload: { polyfill: false },
    rollupOptions: {
      output: {
        // All third-party code (React, ReactDOM, scheduler, lucide icons)
        // in one vendor chunk: it changes only on dependency upgrades, so
        // it stays cached across app deploys, and one chunk compresses
        // better than splitting icons across the lazy page chunks.
        manualChunks(id) {
          if (id.includes('node_modules/')) {
            return 'vendor';
          }
          // Shared page primitives in one chunk instead of three tiny
          // ones: fewer requests and better gzip dictionary sharing.
          if (/components\/(ui|SectionHeader|Pagination)\.jsx$/.test(id)) {
            return 'shared';
          }
        }
      }
    }
  }
});
