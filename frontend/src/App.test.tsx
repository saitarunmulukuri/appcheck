import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from './App'

function mockFetch(payload: unknown) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const emptyPage = { items: [], total: 0, page: 1, page_size: 50 }

describe('App', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('renders the demo sections without fake data', async () => {
    mockFetch(emptyPage)
    render(<App />)

    expect(screen.getByRole('heading', { name: 'PayShield' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Upload an APK' })).toBeInTheDocument()
    expect(await screen.findByText('No scans yet.')).toBeInTheDocument()
  })

  it('lists scans returned by the real API shape', async () => {
    mockFetch({
      items: [
        {
          scan_id: 'abc-123',
          sha256: 'f'.repeat(64),
          filename: 'demo.apk',
          size_bytes: 10,
          status: 'Completed',
          application_name: 'Demo App',
          package_name: null,
          version_name: null,
          version_code: null,
          created_at: '2026-12-19T00:00:00Z',
          updated_at: '2026-12-19T00:00:00Z',
        },
      ],
      total: 1,
      page: 1,
      page_size: 50,
    })
    render(<App />)

    expect(await screen.findByText('demo.apk')).toBeInTheDocument()
    expect(screen.getByText('Completed')).toBeInTheDocument()
    expect(screen.getByText('Demo App')).toBeInTheDocument()
  })
})
