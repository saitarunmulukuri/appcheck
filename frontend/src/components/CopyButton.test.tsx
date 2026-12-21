import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { CopyButton } from './CopyButton'

describe('CopyButton', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('copies the value and confirms it briefly', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    render(<CopyButton value="abc123" label="scan ID" />)
    const button = screen.getByRole('button', { name: 'Copy scan ID' })
    await userEvent.click(button)

    expect(writeText).toHaveBeenCalledWith('abc123')
    expect(screen.getByRole('button', { name: 'scan ID copied' })).toBeInTheDocument()
  })
})
