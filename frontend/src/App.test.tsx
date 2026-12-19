import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import App from './App'

describe('App', () => {
  it('renders the Phase 1 foundation without fake security data', () => {
    render(<App />)

    expect(
      screen.getByRole('heading', { name: /android financial app security analysis/i }),
    ).toBeInTheDocument()
    expect(screen.getByText(/phase 1 project foundation/i)).toBeInTheDocument()
  })
})
