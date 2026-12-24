import { fileURLToPath } from 'node:url'

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The native Android shell loads <origin>/mobile/index.html. In development the
// phone reaches this dev server through `adb reverse tcp:8010 tcp:5173`, so the
// /mobile prefix is rewritten to the normal app paths here.
function mobileUiPath() {
  return {
    name: 'mobile-ui-path',
    configureServer(server: {
      middlewares: {
        use: (handler: (req: { url?: string }, res: unknown, next: () => void) => void) => void
      }
    }) {
      server.middlewares.use((req, _res, next) => {
        if (req.url && req.url.startsWith('/mobile/')) {
          req.url = req.url.slice('/mobile'.length)
        }
        next()
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), mobileUiPath()],
  publicDir: process.env.VITE_BUNDLED_ANDROID === '1' ? false : 'public',
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api':
        process.env.APPCHECK_API_PROXY ??
        process.env.PAYSHIELD_API_PROXY ??
        'http://127.0.0.1:8000',
      '/health':
        process.env.APPCHECK_API_PROXY ??
        process.env.PAYSHIELD_API_PROXY ??
        'http://127.0.0.1:8000',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: true,
  },
})
