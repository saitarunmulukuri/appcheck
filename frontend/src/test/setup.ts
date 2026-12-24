import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

function createMemoryStorage(): Storage {
  const data = new Map<string, string>()
  const storage: Storage = {
    get length() {
      return data.size
    },
    clear() {
      data.clear()
    },
    getItem(key: string) {
      return data.has(key) ? (data.get(key) ?? null) : null
    },
    key(index: number) {
      return [...data.keys()][index] ?? null
    },
    removeItem(key: string) {
      data.delete(key)
    },
    setItem(key: string, value: string) {
      data.set(String(key), String(value))
    },
  }
  return storage
}

// Node's experimental webstorage getter can expose a broken `localStorage`
// (undefined) under jsdom without --localstorage-file. Provide a working one.
try {
  const existing = window.localStorage
  if (!existing) {
    throw new Error('localStorage is unavailable')
  }
  existing.setItem('__appcheck_test_probe__', '1')
  existing.removeItem('__appcheck_test_probe__')
} catch {
  const memory = createMemoryStorage()
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: memory,
  })
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: memory,
    })
  } catch {
    // globalThis may be the same object as window; ignoring is safe.
  }
}

if (!window.matchMedia) {
  // jsdom has no matchMedia. Report false everywhere except reduced motion,
  // which keeps typing/blinking animations deterministic in tests.
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) =>
      ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  })
}

afterEach(() => {
  cleanup()
})

if (typeof window !== 'undefined' && !window.ResizeObserver) {
  window.ResizeObserver = class ResizeObserver {
    private callback: ResizeObserverCallback
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback
    }
    observe(target: Element) {
      this.callback(
        [
          {
            target,
            contentRect: {
              width: 800,
              height: 400,
              top: 0,
              left: 0,
              bottom: 400,
              right: 800,
              x: 0,
              y: 0,
              toJSON: () => ({}),
            } as DOMRectReadOnly,
            borderBoxSize: [],
            contentBoxSize: [],
            devicePixelContentBoxSize: [],
          },
        ],
        this,
      )
    }
    unobserve() {}
    disconnect() {}
  }
}

if (typeof window !== 'undefined') {
  Object.defineProperties(window.HTMLElement.prototype, {
    offsetHeight: { configurable: true, get: () => 400 },
    offsetWidth: { configurable: true, get: () => 800 },
  })
}

if (typeof window !== 'undefined' && !window.DOMMatrixReadOnly) {
  window.DOMMatrixReadOnly = class DOMMatrixReadOnly {
    m22 = 1
    constructor() {}
  } as unknown as typeof DOMMatrixReadOnly
}
