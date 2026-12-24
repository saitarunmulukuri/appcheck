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
