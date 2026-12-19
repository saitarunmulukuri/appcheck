import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { FindingsTable } from './FindingsTable'
import type { Finding } from '@/lib/api'

function makeFinding(overrides: Partial<Finding>): Finding {
  return {
    id: 1,
    scan_id: 'scan-1',
    title: 'Demo finding',
    description: '',
    severity: 'High',
    confidence: 'High',
    category: 'manifest',
    masvs_category: null,
    evidence: null,
    file_path: 'AndroidManifest.xml',
    recommendation: 'Fix it.',
    verification_status: 'automated',
    source: 'mobsf',
    ...overrides,
  }
}

const findings = [
  makeFinding({ id: 1, title: 'WebView file access', category: 'code', severity: 'High' }),
  makeFinding({ id: 2, title: 'Debug certificate', category: 'certificate', severity: 'Medium' }),
]

function renderTable(overrides: Partial<Parameters<typeof FindingsTable>[0]> = {}) {
  return render(
    <FindingsTable
      findings={findings}
      counts={{ Critical: 0, High: 1, Medium: 1, Low: 0, Info: 0 }}
      severity=""
      onSeverityChange={() => {}}
      onExport={() => {}}
      exportDisabled={false}
      {...overrides}
    />,
  )
}

describe('FindingsTable', () => {
  it('renders a row per finding with all columns', () => {
    renderTable()

    const table = screen.getByRole('table')
    expect(within(table).getByText('WebView file access')).toBeInTheDocument()
    expect(within(table).getByText('Debug certificate')).toBeInTheDocument()
    for (const header of [
      'Severity',
      'Finding',
      'Category',
      'Confidence',
      'File',
      'Recommended fix',
    ]) {
      expect(within(table).getByText(header)).toBeInTheDocument()
    }
  })

  it('filters rows by the search box', async () => {
    renderTable()

    await userEvent.type(screen.getByLabelText('Search findings'), 'webview')

    const table = screen.getByRole('table')
    expect(within(table).getByText('WebView file access')).toBeInTheDocument()
    expect(within(table).queryByText('Debug certificate')).not.toBeInTheDocument()
  })

  it('reports the chosen severity chip', async () => {
    const onSeverityChange = vi.fn()
    renderTable({ onSeverityChange })

    await userEvent.click(screen.getByRole('button', { name: 'High (1)' }))

    expect(onSeverityChange).toHaveBeenCalledWith('High')
  })

  it('exports the report when the button is enabled', async () => {
    const onExport = vi.fn()
    renderTable({ onExport })

    await userEvent.click(screen.getByRole('button', { name: /Export Report/ }))

    expect(onExport).toHaveBeenCalled()
  })

  it('shows the diff chip for compared findings', () => {
    renderTable({ diff: { 1: 'New', 2: 'Unchanged' } })

    const table = screen.getByRole('table')
    expect(within(table).getByText('New')).toBeInTheDocument()
    expect(within(table).getByText('Unchanged')).toBeInTheDocument()
  })
})
