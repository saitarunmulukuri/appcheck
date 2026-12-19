import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { AppsList } from './AppsList'
import type { Scan } from '@/lib/api'

function makeScan(overrides: Partial<Scan>): Scan {
  return {
    scan_id: 'scan-1',
    sha256: 'f'.repeat(64),
    filename: 'demo.apk',
    size_bytes: 10,
    status: 'Completed',
    application_name: 'Demo App',
    package_name: 'com.demo',
    version_name: '1.0',
    version_code: 1,
    created_at: '2026-12-19T10:00:00Z',
    updated_at: '2026-12-19T10:00:00Z',
    ...overrides,
  }
}

describe('AppsList', () => {
  it('groups scans per app and shows the latest one', () => {
    const scans = [
      makeScan({ scan_id: 'old', status: 'Failed', created_at: '2026-12-18T10:00:00Z' }),
      makeScan({ scan_id: 'new', status: 'Completed', created_at: '2026-12-19T10:00:00Z' }),
      makeScan({
        scan_id: 'other',
        application_name: 'Other App',
        package_name: 'com.other',
        status: 'Failed',
        created_at: '2026-12-17T10:00:00Z',
      }),
    ]

    render(
      <AppsList
        scans={scans}
        uploading={false}
        onOpen={() => {}}
        onUpload={vi.fn()}
        onDelete={() => {}}
      />,
    )

    expect(screen.getByText('Demo App')).toBeInTheDocument()
    expect(screen.getByText('Other App')).toBeInTheDocument()
    expect(screen.getByText('2 scans')).toBeInTheDocument()
    expect(screen.getByText('Completed')).toBeInTheDocument()
  })

  it('opens the file picker from "Add from files"', async () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click')
    render(
      <AppsList
        scans={[]}
        uploading={false}
        onOpen={() => {}}
        onUpload={vi.fn()}
        onDelete={() => {}}
      />,
    )

    await userEvent.click(screen.getByRole('button', { name: 'Add from files' }))

    expect(clickSpy).toHaveBeenCalled()
    clickSpy.mockRestore()
  })

  it('uploads a chosen APK through the callback', async () => {
    const onUpload = vi.fn(async () => true)
    render(
      <AppsList
        scans={[]}
        uploading={false}
        onOpen={() => {}}
        onUpload={onUpload}
        onDelete={() => {}}
      />,
    )

    const file = new File([new Uint8Array(10)], 'chosen.apk')
    await userEvent.upload(screen.getByLabelText('Add APK from files'), file, {
      applyAccept: false,
    })

    expect(onUpload).toHaveBeenCalledWith(file)
  })

  it('rejects a non-APK file', async () => {
    const onUpload = vi.fn(async () => true)
    render(
      <AppsList
        scans={[]}
        uploading={false}
        onOpen={() => {}}
        onUpload={onUpload}
        onDelete={() => {}}
      />,
    )

    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' })
    await userEvent.upload(screen.getByLabelText('Add APK from files'), file, {
      applyAccept: false,
    })

    expect(screen.getByText('Only single .apk files are supported.')).toBeInTheDocument()
    expect(onUpload).not.toHaveBeenCalled()
  })

  it('removes an app through the callback', async () => {
    const onDelete = vi.fn()
    render(
      <AppsList
        scans={[makeScan({ scan_id: 'to-remove' })]}
        uploading={false}
        onOpen={() => {}}
        onUpload={vi.fn()}
        onDelete={onDelete}
      />,
    )

    await userEvent.click(screen.getByRole('button', { name: 'Remove' }))

    expect(onDelete).toHaveBeenCalledWith('to-remove')
  })
})
