import { afterEach, describe, expect, it, vi } from 'vitest'

import { isInstalledApp } from './platform'

type Bridge = { isNativePlatform?: () => boolean; getPlatform?: () => string }

function setBridge(bridge: Bridge | undefined) {
  if (bridge === undefined) {
    delete (window as Window & { Capacitor?: Bridge }).Capacitor
  } else {
    ;(window as Window & { Capacitor?: Bridge }).Capacitor = bridge
  }
}

describe('isInstalledApp', () => {
  afterEach(() => {
    setBridge(undefined)
    vi.unstubAllGlobals()
  })

  it('is false in a normal browser', () => {
    setBridge(undefined)
    expect(isInstalledApp()).toBe(false)
  })

  it('is false when Capacitor reports the web platform', () => {
    setBridge({ isNativePlatform: () => false })
    expect(isInstalledApp()).toBe(false)
  })

  it('is true inside the installed Android app', () => {
    setBridge({ isNativePlatform: () => true, getPlatform: () => 'android' })
    expect(isInstalledApp()).toBe(true)
  })

  it('falls back to getPlatform for older bridges', () => {
    setBridge({ getPlatform: () => 'android' })
    expect(isInstalledApp()).toBe(true)
    setBridge({ getPlatform: () => 'web' })
    expect(isInstalledApp()).toBe(false)
  })

  it('never throws on a broken bridge', () => {
    setBridge({
      isNativePlatform: () => {
        throw new Error('bridge broken')
      },
    })
    expect(isInstalledApp()).toBe(false)
  })
})
