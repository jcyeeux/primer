import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Primer',
        short_name: 'Primer',
        description: 'Turn your own course materials into hands-on lessons.',
        theme_color: '#f7f5f0',
        background_color: '#f7f5f0',
        display: 'standalone',
        start_url: './',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,json,py}'],
        globIgnores: ['pyodide/**'],
        runtimeCaching: [
          {
            // The Python runtime is ~13 MB: cached on first use, so code runs offline afterwards.
            urlPattern: /\/pyodide\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'python-runtime',
              expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 90 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  test: { environment: 'node' },
} as never);
