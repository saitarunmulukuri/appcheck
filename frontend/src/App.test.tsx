import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from './App'

const emptyPage = { items: [], total: 0, page: 1, page_size: 50 }

function mockFetch() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/api/v1/config')) {
      return new Response(JSON.stringify({ max_apk_size_bytes: 314572800 }), { status: 200 })
    }
    return new Response(JSON.stringify(emptyPage), { status: 200 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('App', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('renders the shell with empty states and the footer', async () => {
    mockFetch()
    render(<App />)

    expect(screen.getByText('PayShield')).toBeInTheDocument()
    expect(screen.getByText('Android APK Security Analyser')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Upload APK for Analysis' })).toBeInTheDocument()
    expect(
      await screen.findByText('No scan selected yet. Upload an APK to begin.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Indicative results. Static analysis only.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'dashboard' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'scans' })).toBeInTheDocument()
  })

  it('switches to the scans tab', async () => {
    mockFetch()
    render(<App />)
    await screen.findByText('No scan selected yet. Upload an APK to begin.')

    const scansTab = screen.getByRole('button', { name: 'scans' })
    scansTab.click()

    expect(
      await screen.findByText('No scans yet. Upload an APK on the Dashboard.'),
    ).toBeInTheDocument()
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
    await userEvent.click(await screen.findByRole('button', { name: 'apps' }))
    await screen.findByText('Demo App')

    await userEvent.click(screen.getByRole('button', { name: 'Remove' }))

    expect(await screen.findByText(/No apps yet/)).toBeInTheDocument()
    const listCallsAfterDelete = fetchMock.mock.calls.filter(
      (call) => String(call[0]).includes('/api/v1/scans?') && deleted,
    )
    expect(listCallsAfterDelete.length).toBeGreaterThan(0)
  })
})
