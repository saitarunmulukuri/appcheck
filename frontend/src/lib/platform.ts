import { hasAndroidPickers } from './android'

interface CapacitorBridge {
  isNativePlatform?: () => boolean
  getPlatform?: () => string
}

function capacitorBridge(): CapacitorBridge | undefined {
  if (typeof window === 'undefined') {
    return undefined
  }
  return (window as Window & { Capacitor?: CapacitorBridge }).Capacitor
}

/**
 * True when the web app is running inside the installed Android/iOS shell
 * (Capacitor injects `window.Capacitor` into its WebView). A normal mobile
 * browser or an in-app browser does not set it, so the install option stays.
 */
export function isInstalledApp(): boolean {
  if (hasAndroidPickers()) return true
  const capacitor = capacitorBridge()
  if (!capacitor) {
    return false
  }
  try {
    if (typeof capacitor.isNativePlatform === 'function') {
      return capacitor.isNativePlatform()
    }
    const platform = capacitor.getPlatform?.()
    return platform === 'android' || platform === 'ios'
  } catch {
    return false
  }
}
