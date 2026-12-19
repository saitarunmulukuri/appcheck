import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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

  it('renders the upload and scans sections without fake data', async () => {
    mockFetch(emptyPage)
    render(<App />)

    expect(screen.getByRole('heading', { name: 'PayShield' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Upload an APK' })).toBeInTheDocument()
    expect(await screen.findByText('No scans yet.')).toBeInTheDocument()
  })

  it('rejects a non-APK file before calling the API', async () => {
    const fetchMock = mockFetch(emptyPage)
    render(<App />)
    await screen.findByText('No scans yet.')
    fetchMock.mockClear()

    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' })
    await userEvent.upload(screen.getByLabelText('APK file'), file, { applyAccept: false })
    await userEvent.click(screen.getByRole('button', { name: 'Upload and scan' }))

    expect(await screen.findByText('Only single .apk files are supported.')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
