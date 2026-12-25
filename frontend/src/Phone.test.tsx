import { render, screen, fireEvent, within } from '@testing-library/react'
import { expect, it, vi, afterEach } from 'vitest'
import { Phone } from './Phone'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

it('checks only the selected package, compares grants and reopens a report offline', async () => {
  const network = vi.fn()
  vi.stubGlobal('fetch', network)
  let time = 1000
  const channel = {
    onmessage: null as null | ((e: { data: string }) => void),
    postMessage: vi.fn((cmd: string) => {
      const apps = [
        { package: 'org.reader', label: 'Reader', icon: '/icon' },
        { package: 'org.maps', label: 'Maps', icon: '/maps' },
      ]
      const result =
        cmd === 'list-apps'
          ? { apps }
          : {
              name: 'Reader',
              pkg: 'org.reader',
              mode: 'installed',
              version: '1',
              time: time++,
              sdk: 35,
              target: 35,
              permissions: ['CAMERA', 'READ_CONTACTS', 'READ_MEDIA_VISUAL_USER_SELECTED'],
              access: {
                CAMERA: time === 1001,
                READ_CONTACTS: false,
                READ_MEDIA_VISUAL_USER_SELECTED: true,
              },
            }
      channel.onmessage?.({ data: JSON.stringify(result) })
    }),
  }
  vi.stubGlobal('AppCheckAndroid', channel)
  render(<Phone />)
  await screen.findByText('Maps')
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'read' } })
  expect(screen.queryByText('Maps')).toBeNull()
  fireEvent.click(screen.getByText('Reader'))
  await screen.findByText('Permission details')
  expect(channel.postMessage).toHaveBeenCalledWith('permissions:org.reader')
  expect(screen.getByText('Selected only')).toBeInTheDocument()
  expect(within(screen.getByText('Camera').parentElement!).getByText('Granted')).toBeInTheDocument()
  fireEvent.click(screen.getByText('Check again'))
  await screen.findByText(/Grants removed · CAMERA/)
  fireEvent.click(screen.getByText('Reports'))
  await screen.findAllByText(/Permissions ·/)
  expect(screen.getAllByText('Reader')).toHaveLength(2)
  fireEvent.click(screen.getAllByText('Reader')[0])
  await screen.findByText('Permission details')
  expect(network).not.toHaveBeenCalled()
})

it('shows theme toggle and settings icon in header and hosts API key, server URL, and USB controls in Settings', async () => {
  const channel = {
    onmessage: null as null | ((e: { data: string }) => void),
    postMessage: vi.fn((cmd: string) => {
      if (cmd === 'list-apps') {
        channel.onmessage?.({ data: JSON.stringify({ apps: [] }) })
      }
    }),
  }
  vi.stubGlobal('AppCheckAndroid', channel)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/assistant/status')) {
        return new Response(
          JSON.stringify({
            available: true,
            model: 'qwen2.5-coder:3b',
            model_installed: true,
            message: 'Ollama ready (qwen2.5-coder:3b).',
          }),
          { status: 200 },
        )
      }
      return new Response(
        JSON.stringify({ status: 'ready', checks: { database: 'ok', redis: 'ok', mobsf: 'ok' } }),
        { status: 200 },
      )
    }),
  )

  render(<Phone />)
  const themeBtn = screen.getByRole('button', { name: /Switch to dark theme/i })
  fireEvent.click(themeBtn)
  expect(document.documentElement.classList.contains('dark')).toBe(true)

  fireEvent.click(screen.getByRole('link', { name: /Open settings/i }))
  expect(await screen.findByText('API key')).toBeInTheDocument()
  expect(screen.getByLabelText('AppCheck API key')).toBeInTheDocument()
  expect(screen.getByLabelText('AppCheck server URL')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Use USB API|Use hosted API/i })).toBeInTheDocument()
  expect(await screen.findByText(/Ollama ready/)).toBeInTheDocument()
})

it('sorts installed apps from low size to high size and high size to low size', async () => {
  const channel = {
    onmessage: null as null | ((e: { data: string }) => void),
    postMessage: vi.fn((cmd: string) => {
      if (cmd === 'list-apps') {
        channel.onmessage?.({
          data: JSON.stringify({
            apps: [
              { package: 'org.big', label: 'BigApp', icon: '/b', sizeBytes: 50 * 1024 * 1024 },
              { package: 'org.tiny', label: 'TinyApp', icon: '/t', sizeBytes: 2 * 1024 * 1024 },
              { package: 'org.mid', label: 'MidApp', icon: '/m', sizeBytes: 15 * 1024 * 1024 },
            ],
          }),
        })
      }
    }),
  }
  vi.stubGlobal('AppCheckAndroid', channel)
  render(<Phone />)
  await screen.findByText('TinyApp')
  expect(screen.queryByText('Inspect any app')).toBeNull()
  expect(screen.getByText('2 MiB')).toBeInTheDocument()

  const sortBtn = screen.getByRole('button', { name: /Sort apps by size/i })
  fireEvent.click(sortBtn)
  expect(sortBtn).toHaveTextContent('Low → High')
  const ascOrder = screen
    .getAllByRole('button', { name: /org\.(tiny|mid|big)/ })
    .map((el) => el.textContent)
  expect(ascOrder[0]).toContain('TinyApp')
  expect(ascOrder[2]).toContain('BigApp')

  fireEvent.click(sortBtn)
  expect(sortBtn).toHaveTextContent('High → Low')
  const descOrder = screen
    .getAllByRole('button', { name: /org\.(tiny|mid|big)/ })
    .map((el) => el.textContent)
  expect(descOrder[0]).toContain('BigApp')
  expect(descOrder[2]).toContain('TinyApp')
})
