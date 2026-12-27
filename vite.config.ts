import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    rolldownOptions: {
      onwarn(warning, defaultHandler) {
        // React Server Component directives have no effect in this browser-only app.
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE' && warning.id?.includes('lucide-react/')) return
        defaultHandler(warning)
      },
    },
  },
})
