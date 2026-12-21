import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RulesPage } from './RulesPage'

const rule = {
  rule_id: 'duplicate_reference',
  title: 'Duplicate reference number',
  description: 'The same UPI reference appears on more than one transaction.',
  recommendation: 'Check with the recipient whether this was two separate payments.',
  enabled: true,
  updated_at: '2026-12-20T10:00:00Z',
}

function mockFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/api/v1/rules/') && init?.method === 'PATCH') {
        return new Response(JSON.stringify({ ...rule, enabled: false }), { status: 200 })
      }
      return new Response(JSON.stringify([rule]), { status: 200 })
    }),
  )
}

describe('RulesPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('lists rules with their wording and recommendation', async () => {
    mockFetch()
    render(<RulesPage />)

    expect(await screen.findByRole('heading', { name: 'Duplicate reference number' })).toBeVisible()
    expect(screen.getByText(/Check with the recipient/)).toBeInTheDocument()
    expect(screen.getByText('1 of 1 rules enabled')).toBeInTheDocument()
    expect(screen.getByText(/never confirmed fraud/)).toBeInTheDocument()
  })

  it('toggles a rule and reports that indicators were refreshed', async () => {
    mockFetch()
    render(<RulesPage />)
    const toggle = await screen.findByRole('switch', {
      name: 'Toggle Duplicate reference number',
    })
    expect(toggle).toHaveAttribute('aria-checked', 'true')

    await userEvent.click(toggle)

    expect(await screen.findByRole('status')).toHaveTextContent(
      'disabled. Indicators for completed imports were refreshed.',
    )
    expect(toggle).toHaveAttribute('aria-checked', 'false')
  })
})
