import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { InstalledAppsPage } from './InstalledAppsPage'

interface Channel {
  postMessage: (value: string) => void
  onmessage: ((event: MessageEvent<string>) => void) | null
}

const apps = [
  {
    package: 'com.alpha',
    label: 'Alpha',
    versionName: '1.0',
    versionCode: '1',
    icon: '',
    targetSdk: 33,
    systemApp: false,
  },
  {
    package: 'com.beta',
    label: 'Beta',
    versionName: '2.0',
    versionCode: '2',
    icon: '',
    targetSdk: 34,
    systemApp: false,
  },
]

function installChannel(): Channel {
  const channel: Channel = {
    onmessage: null,
    postMessage: vi.fn((command: string) => {
      queueMicrotask(() => {
        if (command === 'list-apps') {
          channel.onmessage?.({ data: JSON.stringify({ apps }) } as MessageEvent<string>)
        } else if (command.startsWith('stage-app:')) {
          const packageName = command.slice('stage-app:'.length)
          channel.onmessage?.({
            data: JSON.stringify({
              name: packageName + '.apk',
              path: '/apk-selection/' + packageName,
            }),
          } as MessageEvent<string>)
        }
      })
    }),
  }
  ;(window as Window & { PayShieldAndroid?: Channel }).PayShieldAndroid = channel
  return channel
}

function mockFetch() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.startsWith('/apk-selection/')) {
      return new Response(new Blob([new Uint8Array(10)]), { status: 200 })
    }
    if (url.includes('/api/v1/scans') && init?.method === 'POST') {
      const file = (init.body as FormData).get('file') as File
      return new Response(
        JSON.stringify({
          scan_id: file.name === 'com.beta.apk' ? 'scan-2' : 'scan-1',
          filename: 'com.alpha.apk',
          sha256: 'f'.repeat(64),
          size_bytes: 10,
          status: 'Queued',
          application_name: null,
          package_name: null,
          version_name: 'unknown',
          version_code: null,
          created_at: '2026-12-21T00:00:00Z',
          updated_at: '2026-12-21T00:00:00Z',
        }),
        { status: 202 },
      )
    }
    return new Response('[]', { status: 200 })
  })
  vi.stubGlobal('XMLHttpRequest', undefined)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('InstalledAppsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    delete (window as Window & { PayShieldAndroid?: Channel }).PayShieldAndroid
  })

  it('explains that it needs the Android app in a browser', () => {
    render(<InstalledAppsPage />)

    expect(screen.getByText(/needs the PayShield Android app/)).toBeInTheDocument()
  })

  it('lists, searches and scans a selected installed app', async () => {
    const channel = installChannel()
    mockFetch()
    render(<InstalledAppsPage />)

    expect(await screen.findByText('Alpha')).toBeInTheDocument()
    expect(screen.getByText('Beta')).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('Search installed apps'), 'beta')
    expect(screen.getByText('Beta')).toBeInTheDocument()
    expect(screen.queryByText('Alpha')).not.toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('Search installed apps'))

    await userEvent.click(screen.getByLabelText('Select Alpha'))
    await userEvent.click(screen.getByRole('button', { name: 'Scan selected (1)' }))

    expect(await screen.findByText('Queued')).toBeInTheDocument()
    expect(channel.postMessage).toHaveBeenCalledWith('stage-app:com.alpha')
    expect(screen.getByRole('link', { name: 'View scan' })).toHaveAttribute(
      'href',
      '#/scans/scan-1',
    )
  })

  it('submits a batch in order and links each scan', async () => {
    const channel = installChannel()
    mockFetch()
    render(<InstalledAppsPage />)

    await userEvent.click(await screen.findByLabelText('Select Alpha'))
    await userEvent.click(screen.getByLabelText('Select Beta'))
    await userEvent.click(screen.getByRole('button', { name: 'Scan selected (2)' }))

    await waitFor(() => expect(screen.getAllByRole('link', { name: 'View scan' })).toHaveLength(2))
    const [first, second] = screen.getAllByRole('link', { name: 'View scan' })
    expect(first).toHaveAttribute('href', '#/scans/scan-1')
    expect(second).toHaveAttribute('href', '#/scans/scan-2')
    const commands = vi.mocked(channel.postMessage).mock.calls.map(([command]) => command)
    expect(commands).toEqual(['list-apps', 'stage-app:com.alpha', 'stage-app:com.beta'])
  })

  it('shows the device inventory while the scan API is disconnected', async () => {
    installChannel()
    render(<InstalledAppsPage canScan={false} />)

    expect(await screen.findByText('Alpha')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Scan Alpha' })).toBeDisabled()
  })
})
