import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.payshield.app',
  appName: 'PayShield',
  webDir: 'dist',
  // For a phone demo you can instead load the Vite dev server through the
  // WebView (the Vite proxy then reaches the localhost-bound backend):
  // server: { url: 'http://192.168.0.101:5173', cleartext: true },
}

export default config
