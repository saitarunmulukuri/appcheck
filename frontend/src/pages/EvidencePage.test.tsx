import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { EvidencePage } from './EvidencePage'

const evidence = {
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
}

const transaction = {
  id: 1,
  occurred_date: '2026-12-01',
  occurred_time: '10:15:00',
  source_app: 'PhonePe',
  counterparty: 'Shop',
  direction: 'debit',
  amount_minor: 10000,
  currency: 'INR',
  upi_reference: 'R1',
  status_text: 'SUCCESS',
  row_number: 2,
  parse_confidence: 'High',
}

const custody = {
  id: 1,
  action: 'imported',
  actor: 'local-user',
  detail: 'sha256=aaaa... size=120 file=statement.csv',
  created_at: '2026-12-19T10:00:00Z',
}

function json(payload: unknown) {
  return new Response(JSON.stringify(payload), { status: 200 })
}

function mockFetch() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/transactions')) {
      return json({ items: [transaction], total: 1, page: 1, page_size: 100 })
    }
    if (url.includes('/flags')) {
      return json([])
    }
    if (url.includes('/custody')) {
      return json([custody])
    }
    return json({ items: [evidence], total: 1, page: 1, page_size: 50 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('EvidencePage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('lists imported statements', async () => {
    mockFetch()
    render(<EvidencePage />)

    expect(await screen.findByText('statement.csv')).toBeInTheDocument()
    expect(screen.getByText('Imported statements')).toBeInTheDocument()
  })

  it('shows transactions and custody for an import', async () => {
    mockFetch()
    render(<EvidencePage />)

    await userEvent.click(await screen.findByRole('button', { name: 'Open transactions' }))

    expect(await screen.findByText('Shop')).toBeInTheDocument()
    expect(screen.getByText('₹100.00')).toBeInTheDocument()
    expect(await screen.findByText(/imported/)).toBeInTheDocument()
  })

  it('requests a direction filter from the API', async () => {
    const fetchMock = mockFetch()
    render(<EvidencePage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Open transactions' }))
    await screen.findByText('Shop')

    await userEvent.selectOptions(screen.getByLabelText('Direction'), 'debit')

    await waitFor(() => {
      const urls = fetchMock.mock.calls.map((call) => String(call[0]))
      expect(urls.some((url) => url.includes('direction=debit'))).toBe(true)
    })
  })
})
