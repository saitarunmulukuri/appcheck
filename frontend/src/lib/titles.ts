import type { Route } from './router'

export const APP_TITLE = 'PayShield'

const STATIC_TITLES: Record<string, string> = {
  '/': 'Overview',
  '/upload': 'Upload APK',
  '/scans': 'Scan history',
  '/apps': 'Apps',
  '/installed-apps': 'Installed apps',
  '/evidence': 'Transaction evidence',
  '/rules': 'Fraud rules',
  '/settings': 'Settings',
}

/** Short page name for a route, used in the document title. */
export function pageTitle(route: Route): string {
  const staticTitle = STATIC_TITLES[route.path]
  if (staticTitle) {
    return staticTitle
  }
  const [first, second, third] = route.segments
  if (first === 'scans' && second && third === 'report') {
    return 'Scan report'
  }
  if (first === 'scans' && second) {
    return 'Scan details'
  }
  if (first === 'evidence' && second && third === 'report') {
    return 'Forensic report'
  }
  if (first === 'evidence' && second) {
    return 'Statement import'
  }
  if (first === 'transactions' && second) {
    return 'Transaction details'
  }
  return 'Page not found'
}

export function documentTitle(route: Route): string {
  return `${pageTitle(route)} · ${APP_TITLE}`
}
