import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import App from './App'

const emptyPage = { items: [], total: 0, page: 1, page_size: 50 }
const emptyOverview = {
  scans_total: 0,
  scans_completed: 0,
  scans_active: 0,
  scans_failed: 0,
  apps_total: 0,
  severity_counts: {},
  recent_scans: [],
  apps: [],
}

function mockFetch(options: { configStatus?: number } = {}) {
  const { configStatus = 200 } = options
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/api/v1/config')) {
      if (configStatus !== 200) {
        return new Response(JSON.stringify({ detail: 'Invalid API key' }), {
          status: configStatus,
        })
      }
      return new Response(JSON.stringify({ max_apk_size_bytes: 314572800 }), { status: 200 })
    }
    if (url.includes('/api/v1/overview')) {
      return new Response(JSON.stringify(emptyOverview), { status: 200 })
    }
    return new Response(JSON.stringify(emptyPage), { status: 200 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function goTo(hash: string) {
  window.location.hash = hash
  window.dispatchEvent(new Event('hashchange'))
}

describe('App', () => {
  beforeEach(() => {
    window.location.hash = '#/'
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    window.location.hash = '#/'
  })

  it('renders the shell with the overview, navigation and footer', async () => {
    mockFetch()
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()
    expect(document.title).toBe('Overview · AppCheck')
    expect(screen.getAllByText('AppCheck').length).toBeGreaterThan(0)
    expect(
      screen.getAllByText('Mobile Application Security & Inspection Tool').length,
    ).toBeGreaterThan(0)
    expect(screen.getAllByText('Indicative results. Static analysis only.').length).toBeGreaterThan(
      0,
    )
    expect(await screen.findByText('Start with an Android APK')).toBeInTheDocument()

    const nav = screen.getByRole('navigation', { name: 'Main navigation' })
    for (const label of [
      'Overview',
      'Upload APK',
      'Scan history',
      'Apps',
      'Installed apps',
      'Settings',
    ]) {
      expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument()
    }
    expect(
      within(nav).queryByRole('link', { name: 'Transaction evidence' }),
    ).not.toBeInTheDocument()
    expect(within(nav).queryByRole('link', { name: 'Fraud rules' })).not.toBeInTheDocument()
  })

  it('routes to the scan history page', async () => {
    mockFetch()
    render(<App />)
    await screen.findByRole('heading', { name: 'Overview' })

    goTo('#/scans')

    expect(await screen.findByRole('heading', { name: 'Scan history' })).toBeInTheDocument()
    expect(await screen.findByText('No scans yet')).toBeInTheDocument()
    expect(document.title).toBe('Scan history · AppCheck')
  })

  it('asks for an API key when the API rejects the request', async () => {
    mockFetch({ configStatus: 401 })
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'API key required' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open settings' })).toHaveAttribute(
      'href',
      '#/settings',
    )

    goTo('#/settings')

    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByLabelText('API key')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save key' })).toBeInTheDocument()
  })

  it('shows a retry state when the API cannot be reached', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    render(<App />)

    expect(
      await screen.findByRole('heading', { name: 'Cannot reach the AppCheck API' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })

  it('sends the DELETE and refetches the list instead of hiding the row locally', async () => {
    const scan = {
      scan_id: 'scan-1',
      sha256: 'f'.repeat(64),
      filename: 'demo.apk',
      size_bytes: 10,
      status: 'Completed',
      application_name: 'Demo App',
      package_name: 'com.demo',
      version_name: '1.0',
      version_code: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    let deleted = false
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/api/v1/config')) {
        return new Response(JSON.stringify({ max_apk_size_bytes: 314572800 }), { status: 200 })
      }
      if (url.includes('/api/v1/overview')) {
        return new Response(JSON.stringify(emptyOverview), { status: 200 })
      }
      if (init?.method === 'DELETE') {
        expect(url).toContain('/api/v1/scans/scan-1')
        deleted = true
        return new Response(null, { status: 204 })
      }
      const page = deleted
        ? { items: [], total: 0, page: 1, page_size: 50 }
        : { items: [scan], total: 1, page: 1, page_size: 50 }
      return new Response(JSON.stringify(page), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<App />)
    const nav = await screen.findByRole('navigation', { name: 'Main navigation' })
    await userEvent.click(within(nav).getByRole('link', { name: 'Apps' }))
    await screen.findByText('Demo App')

    await userEvent.click(screen.getByRole('button', { name: 'Remove' }))

    expect(await screen.findByText(/No apps yet/)).toBeInTheDocument()
    const listCallsAfterDelete = fetchMock.mock.calls.filter(
      (call) => String(call[0]).includes('/api/v1/scans?') && deleted,
    )
    expect(listCallsAfterDelete.length).toBeGreaterThan(0)
  })
})
