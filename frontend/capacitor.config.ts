import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.payshield.app',
  appName: 'PayShield',
  webDir: 'dist',
  // Loads the deployed app (which proxies /api to the Render API).
  // The API key is entered manually in the app's key card - never baked in,
  // because anyone can unzip a debug APK and read embedded values.
  server: {
    url: 'https://payshield-frontend-three.vercel.app',
    cleartext: false,
  },
}

export default config
