import { describe, expect, it } from 'vitest'

import { readRoute } from './router'
import { documentTitle, pageTitle } from './titles'

function routeFor(hash: string) {
  window.location.hash = hash
  return readRoute()
}

describe('pageTitle', () => {
  it('names the top-level pages', () => {
    expect(pageTitle(routeFor('#/'))).toBe('Overview')
    expect(pageTitle(routeFor('#/upload'))).toBe('Upload APK')
    expect(pageTitle(routeFor('#/scans'))).toBe('Scan history')
    expect(pageTitle(routeFor('#/apps'))).toBe('Apps')
    expect(pageTitle(routeFor('#/evidence'))).toBe('Transaction evidence')
    expect(pageTitle(routeFor('#/rules'))).toBe('Fraud rules')
    expect(pageTitle(routeFor('#/settings'))).toBe('Settings')
  })

  it('names the detail pages', () => {
    expect(pageTitle(routeFor('#/scans/abc'))).toBe('Scan details')
    expect(pageTitle(routeFor('#/scans/abc/report'))).toBe('Scan report')
    expect(pageTitle(routeFor('#/evidence/e1'))).toBe('Statement import')
    expect(pageTitle(routeFor('#/evidence/e1/report'))).toBe('Forensic report')
    expect(pageTitle(routeFor('#/transactions/12'))).toBe('Transaction details')
  })

  it('falls back to not found', () => {
    expect(pageTitle(routeFor('#/nowhere'))).toBe('Page not found')
    expect(documentTitle(routeFor('#/'))).toBe('Overview · PayShield')
  })
})
