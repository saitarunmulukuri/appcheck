import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiKeyCard } from './ApiKeyCard'

const STORAGE_KEY = 'payshield-api-key'

function mockApi(options: { status?: number } = {}) {
  const { status = 200 } = options
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/api/v1/config')) {
      if (status !== 200) {
        return new Response(JSON.stringify({ detail: 'Invalid or missing API key' }), { status })
      }
      return new Response(JSON.stringify({ max_apk_size_bytes: 314572800 }), { status: 200 })
    }
    return new Response('{}', { status: 200 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('ApiKeyCard', () => {
  afterEach(() => {
    window.localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('validates a bare key and stores it in this browser only', async () => {
    mockApi()
    render(<ApiKeyCard />)

    await userEvent.type(screen.getByLabelText('API key'), 'shared-demo-key')
    await userEvent.click(screen.getByRole('button', { name: 'Save key' }))

    expect(await screen.findByText('Key accepted and saved in this browser.')).toBeInTheDocument()
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('shared-demo-key')
    expect(screen.getByLabelText('API key')).toHaveValue('')
  })

  it('extracts the key from pasted .env contents', async () => {
    mockApi()
    render(<ApiKeyCard />)

    const input = screen.getByLabelText('API key')
    await userEvent.click(input)
    await userEvent.paste('export PAYSHIELD_API_KEY="env-key"\nMOBSF_API_KEY=other')

    expect(input).toHaveValue('env-key')
    await userEvent.click(screen.getByRole('button', { name: 'Save key' }))

    expect(await screen.findByText('Key accepted and saved in this browser.')).toBeInTheDocument()
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('env-key')
  })

  it('imports a .env file and validates it immediately', async () => {
    mockApi()
    render(<ApiKeyCard />)

    const file = new File(['PAYSHIELD_API_KEY="file-key"\n'], '.env', { type: 'text/plain' })
    await userEvent.upload(screen.getByLabelText('Import .env file'), file)

    expect(await screen.findByText('Key accepted and saved in this browser.')).toBeInTheDocument()
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('file-key')
  })

  it('shows the API error and stores nothing when the key is rejected', async () => {
    mockApi({ status: 401 })
    render(<ApiKeyCard />)

    await userEvent.type(screen.getByLabelText('API key'), 'wrong-key')
    await userEvent.click(screen.getByRole('button', { name: 'Save key' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The API rejected this key (401). Check the value and try again.',
    )
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(screen.queryByText(/wrong-key/)).not.toBeInTheDocument()
  })

  it('explains when no key can be found in the pasted text', async () => {
    mockApi()
    render(<ApiKeyCard />)

    await userEvent.type(screen.getByLabelText('API key'), 'FOO=1 BAR=2')
    await userEvent.click(screen.getByRole('button', { name: 'Save key' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No API key found.')
  })
})
