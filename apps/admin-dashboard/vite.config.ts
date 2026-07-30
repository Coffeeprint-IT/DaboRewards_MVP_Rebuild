import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react(), tailwindcss()],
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

          // Core React runtime
          if (
            id.includes('/react/') ||
            id.includes('/react-dom/') ||
            id.includes('/scheduler/')
          ) return 'vendor-react'

          // Router
          if (id.includes('/react-router/')) return 'vendor-router'

          // Icon library
          if (id.includes('/lucide-react/')) return 'vendor-icons'

          // Recharts + all d3 sub-packages (the heaviest dependency in admin)
          if (
            id.includes('/recharts/') ||
            id.includes('/d3-') ||
            id.includes('/d3/') ||
            id.includes('/victory-') ||
            id.includes('/internmap/') ||
            id.includes('/robust-predicates/')
          ) return 'vendor-charts'

          // Supabase client + auth
          if (id.includes('/@supabase/')) return 'vendor-supabase'

          return 'vendor-misc'
        },
      },
    },
  },
})
