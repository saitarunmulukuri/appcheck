import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { TransactionDetailPage } from './TransactionDetailPage'

const detail = {
  transaction: {
    id: 1,
    occurred_date: '2026-12-01',
    occurred_time: '10:15:00',
    source_app: 'PhonePe',
    counterparty: 'Shop',
    direction: 'debit',
    amount_minor: 12345,
    currency: 'INR',
    upi_reference: 'R1',
    status_text: 'SUCCESS',
    row_number: 2,
    parse_confidence: 'High',
    transaction_id: null,
    verification_status: 'unverified',
    evidence_source: 'csv',
  },
  evidence: {
    id: 'ev-1',
    sha256: 'a'.repeat(64),
    original_filename: 'statement.csv',
    content_type: 'csv',
    size_bytes: 120,
    status: 'Completed',
    error: null,
    row_count: 1,
    created_at: '2026-12-19T10:00:00Z',
    updated_at: '2026-12-19T10:00:00Z',
  },
  custody: [
    {
      id: 1,
      action: 'imported',
      actor: 'local-user',
      detail: 'sha256=aaaa... file=statement.csv',
      created_at: '2026-12-19T10:00:00Z',
    },
  ],
}

function mockFetch(payload: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 })),
  )
}

describe('TransactionDetailPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the transaction, the evidence hash and the custody trail', async () => {
    mockFetch(detail)
    render(<TransactionDetailPage transactionId={1} onBack={() => {}} />)

    expect(await screen.findByText('Shop')).toBeInTheDocument()
    expect(screen.getByText('₹123.45')).toBeInTheDocument()
    expect(screen.getByText(`SHA-256 ${'a'.repeat(64)}`)).toBeInTheDocument()
    expect(screen.getByText('imported')).toBeInTheDocument()
    expect(screen.getByText('unverified')).toBeInTheDocument()
  })

  it('returns to the list', async () => {
    const onBack = vi.fn()
    mockFetch(detail)
    render(<TransactionDetailPage transactionId={1} onBack={onBack} />)
    await screen.findByText('Shop')

    await userEvent.click(screen.getByRole('button', { name: 'Back to transactions' }))

    expect(onBack).toHaveBeenCalled()
  })
})
