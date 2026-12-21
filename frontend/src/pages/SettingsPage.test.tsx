import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SettingsPage } from './SettingsPage'

function mockHealth(options: { live?: boolean } = {}) {
  const { live = true } = options
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/health/live')) {
        return new Response(JSON.stringify({ status: live ? 'ok' : 'error' }), {
          status: live ? 200 : 503,
        })
      }
      if (url.includes('/health/ready')) {
        return new Response(
          JSON.stringify({
            detail: {
              checks: { database: 'ok', redis: 'unavailable', mobsf: 'unavailable' },
            },
          }),
          { status: 503 },
        )
      }
      return new Response('{}', { status: 200 })
    }),
  )
}

function renderSettings(apiStatus: 'ok' | 'unauthorized' | 'unavailable' | 'checking') {
  return render(
    <SettingsPage
      apiStatus={apiStatus}
      maxApkBytes={314572800}
      onRefreshStatus={() => {}}
      onKeySaved={() => {}}
    />,
  )
}

describe('SettingsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the connection state, limits and readiness checks', async () => {
    mockHealth()
    renderSettings('ok')

    expect(screen.getByText('Connected')).toBeInTheDocument()
    expect(screen.getByText('300 MiB')).toBeInTheDocument()

    expect(await screen.findByText('API process')).toBeInTheDocument()
    expect(screen.getByText('Online')).toBeInTheDocument()
    expect(screen.getByText('Database')).toBeInTheDocument()
    expect(screen.getByText('Redis queue')).toBeInTheDocument()
    expect(screen.getByText('MobSF scanner')).toBeInTheDocument()
    expect(await screen.findByText(/Overall readiness:/)).toHaveTextContent('Degraded')
    expect(screen.getByText(/At least one dependency is unavailable/)).toBeInTheDocument()
  })

  it('asks for the key when the API rejects the request', () => {
    mockHealth()
    renderSettings('unauthorized')
    expect(screen.getByText('Key required')).toBeInTheDocument()
    expect(screen.getByText(/rejected the request/)).toBeInTheDocument()
  })

  it('explains when the API cannot be reached', () => {
    mockHealth({ live: false })
    renderSettings('unavailable')
    expect(screen.getByText('Unreachable')).toBeInTheDocument()
    expect(screen.getByText(/did not answer/)).toBeInTheDocument()
  })
})
