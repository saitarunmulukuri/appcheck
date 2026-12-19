import { render, screen } from '@testing-library/react'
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
})
