import { useEffect, useState } from 'react'

/**
 * Hash-based routing keeps navigation working when the app is served as a
 * static build (Vercel, Capacitor WebView) without any server rewrites.
 */
export interface Route {
  path: string
  segments: string[]
  query: URLSearchParams
}

function parseHash(): string {
  const raw = window.location.hash.replace(/^#/, '')
  if (!raw) {
    return '/'
  }
  return raw.startsWith('/') ? raw : `/${raw}`
}

export function readRoute(): Route {
  const raw = parseHash()
  const [pathPart, queryPart = ''] = raw.split('?')
  const path = pathPart || '/'
  const segments = path
    .split('/')
    .filter(Boolean)
    .map((segment) => {
      try {
        return decodeURIComponent(segment)
      } catch {
        return segment
      }
    })
  return { path, segments, query: new URLSearchParams(queryPart) }
}

export function navigate(to: string, options: { replace?: boolean } = {}): void {
  const next = to.startsWith('/') ? to : `/${to}`
  const hash = `#${next}`
  if (window.location.hash === hash) {
    return
  }
  if (options.replace) {
    window.history.replaceState(null, '', hash)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  } else {
    window.location.hash = next
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => readRoute())

  useEffect(() => {
    const onChange = () => setRoute(readRoute())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])

  return route
}
