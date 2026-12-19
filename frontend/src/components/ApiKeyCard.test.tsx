import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'

import { ApiKeyCard } from './ApiKeyCard'

describe('ApiKeyCard', () => {
  afterEach(() => {
    window.localStorage.clear()
  })

  it('stores the key in this browser only', async () => {
    render(<ApiKeyCard />)

    await userEvent.type(screen.getByLabelText('API key'), 'shared-demo-key')
    await userEvent.click(screen.getByRole('button', { name: 'Save key' }))

    expect(window.localStorage.getItem('payshield-api-key')).toBe('shared-demo-key')
    expect(screen.getByText('Key saved in this browser.')).toBeInTheDocument()
  })
})
