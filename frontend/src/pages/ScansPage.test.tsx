import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ScansPage } from './ScansPage'

const scan = {
  scan_id: 'scan-1',
  sha256: 'a'.repeat(64),
  filename: 'demo.apk',
  size_bytes: 2048,
  status: 'Failed',
  application_name: 'Demo App',
  package_name: 'com.example.demo',
  version_name: '1.0',
  version_code: 1,
  created_at: '2026-12-20T10:00:00Z',
  updated_at: '2026-12-20T10:01:00Z',
}

function mockFetch() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/api/v1/scans')) {
      return new Response(JSON.stringify({ items: [scan], total: 1, page: 1, page_size: 8 }), {
        status: 200,
      })
    }
    return new Response('{}', { status: 200 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('ScansPage URL state', () => {
  beforeEach(() => {
    window.location.hash = '#/scans'
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    window.location.hash = '#/scans'
  })

  it('reads the status filter from the URL and requests it', async () => {
    window.location.hash = '#/scans?status=Failed'
    const fetchMock = mockFetch()
    render(<ScansPage />)

    expect(await screen.findByText('Demo App')).toBeInTheDocument()
    expect(screen.getByLabelText('Filter by status')).toHaveValue('Failed')
    const requested = fetchMock.mock.calls.map(([url]) => String(url))
    expect(requested.some((url) => url.includes('status=Failed'))).toBe(true)
  })

  it('writes filter changes back to the URL', async () => {
    const fetchMock = mockFetch()
    render(<ScansPage />)
    await screen.findByText('Demo App')

    await userEvent.selectOptions(screen.getByLabelText('Filter by status'), 'Completed')

    expect(window.location.hash).toContain('status=Completed')
    const requested = fetchMock.mock.calls.map(([url]) => String(url))
    expect(requested.some((url) => url.includes('status=Completed'))).toBe(true)
  })

  it('ignores an unknown status in the URL', async () => {
    window.location.hash = '#/scans?status=Bogus'
    mockFetch()
    render(<ScansPage />)

    await screen.findByText('Demo App')
    expect(screen.getByLabelText('Filter by status')).toHaveValue('')
  })
})
