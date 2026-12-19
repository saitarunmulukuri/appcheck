import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.payshield.app',
  appName: 'PayShield',
  webDir: 'dist',
  // Local-only demo: the WebView loads the Vite dev server through
  // `adb reverse tcp:5173 tcp:5173` over USB, so the API proxy works with
  // no tunnel, no Vercel and no LAN IP. The dev server must be running.
  server: {
    url: 'http://localhost:5173',
    cleartext: true,
  },
}

export default config
