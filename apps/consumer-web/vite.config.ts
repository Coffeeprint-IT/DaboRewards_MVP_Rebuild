import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// Auto-increment cache ID on every build — forces all PWA clients to update
const BUILD_CACHE_ID = `dabo-${Date.now()}`

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'robots.txt'],
      manifest: {
        name: 'DaboRewards',
        short_name: 'DaboRewards',
        description: "Scan. Earn. Win. — Malaysia's loyalty rewards platform.",
        theme_color: '#8215E8',
        background_color: '#F8F9FA',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        orientation: 'portrait-primary',
        categories: ['lifestyle', 'shopping'],
        icons: [
          {
            src: 'icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: 'favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        // Bump the cache name version to force all old clients to update immediately.
        // Change this string every time you need to bust stale PWA caches.
        cacheId: BUILD_CACHE_ID,
        // skipWaiting + clientsClaim: new SW takes over all tabs immediately
        // so phone and desktop always run the same version after any deployment.
        skipWaiting: true,
        clientsClaim: true,
        // Precache all static assets
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // SPA navigation fallback: all nav requests serve cached index.html
        navigateFallback: '/index.html',
        // QR deep links and admin routes must not fallback
        navigateFallbackDenylist: [/^\/admin/, /^\/api/],
        runtimeCaching: [
          {
            // Supabase API — never cache; always require live network
            urlPattern: ({ url }) => url.hostname.endsWith('.supabase.co'),
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@dabo/ui': path.resolve(__dirname, '../../packages/ui/src/index.ts'),
      '@dabo/types': path.resolve(__dirname, '../../packages/types/src/index.ts'),
      '@dabo/utils': path.resolve(__dirname, '../../packages/utils/src/index.ts'),
      '@dabo/services': path.resolve(__dirname, '../../packages/services/src/index.ts'),
      '@dabo/hooks': path.resolve(__dirname, '../../packages/hooks/src/index.ts'),
    },
  },
  assetsInclude: ['**/*.svg', '**/*.csv'],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return

          // Core React runtime — always needed, cached long-term
          if (
            id.includes('/react/') ||
            id.includes('/react-dom/') ||
            id.includes('/scheduler/')
          ) return 'vendor-react'

          // Router — small but used on every route
          if (id.includes('/react-router/')) return 'vendor-router'

          // Icon library — tree-shaken but still sizable
          if (id.includes('/lucide-react/')) return 'vendor-icons'

          // Animation — only needed on pages that use motion
          if (id.includes('/motion/') || id.includes('/framer-motion/'))
            return 'vendor-motion'

          // Supabase client + auth
          if (id.includes('/@supabase/')) return 'vendor-supabase'

          // Everything else in node_modules (includes Radix UI + misc)
          // Note: keeping Radix in vendor-misc avoids a circular-chunk warning
          // caused by radix → misc → radix cross-imports in the Rollup graph.
          return 'vendor-misc'
        },
      },
    },
  },
})
