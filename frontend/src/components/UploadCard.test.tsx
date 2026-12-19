import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { UploadCard } from './UploadCard'

function renderCard() {
  return render(
    <UploadCard maxBytes={300 * 1024 * 1024} uploading={false} error="" onUpload={vi.fn()} />,
  )
}

describe('UploadCard', () => {
  it('shows the real file name, size and the ready tag', async () => {
    renderCard()

    const file = new File([new Uint8Array(272)], 'sample.apk', {
      type: 'application/vnd.android.package-archive',
    })
    await userEvent.upload(screen.getByLabelText('APK file'), file, { applyAccept: false })

    expect(screen.getByText('sample.apk')).toBeInTheDocument()
    expect(screen.getByText('272 B')).toBeInTheDocument()
    expect(screen.getByText('Ready to analyse')).toBeInTheDocument()
  })

  it('rejects a non-APK file and shows the size limit', async () => {
    renderCard()

    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' })
    await userEvent.upload(screen.getByLabelText('APK file'), file, { applyAccept: false })

    expect(screen.getByText('Only single .apk files are supported.')).toBeInTheDocument()
    expect(screen.getByText('Static analysis only. Max 300 MiB')).toBeInTheDocument()
  })
})
