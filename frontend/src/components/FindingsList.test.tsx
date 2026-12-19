import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { FindingsList } from './FindingsList'
import type { Finding } from '@/lib/api'

const finding: Finding = {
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
  recommendation: null,
  verification_status: 'automated',
  source: 'mobsf',
}

const counts = { Critical: 0, High: 1, Medium: 0, Low: 0, Info: 0 }

function renderList() {
  return render(
    <FindingsList findings={[finding]} counts={counts} severity="" onSeverityChange={() => {}} />,
  )
}

describe('FindingsList', () => {
  it('renders the card view for phones', () => {
    renderList()

    const cards = screen.getByTestId('findings-cards')
    expect(within(cards).getByText('Demo finding')).toBeInTheDocument()
    expect(within(cards).getByText('High')).toBeInTheDocument()
  })

  it('renders the table view for wider layouts', () => {
    renderList()

    const table = screen.getByTestId('findings-table')
    expect(within(table).getByRole('table')).toBeInTheDocument()
    expect(within(table).getByText('Demo finding')).toBeInTheDocument()
  })

  it('reports the chosen severity filter', async () => {
    const onSeverityChange = vi.fn()
    render(
      <FindingsList
        findings={[finding]}
        counts={counts}
        severity=""
        onSeverityChange={onSeverityChange}
      />,
    )

    await userEvent.click(screen.getByRole('button', { name: 'High (1)' }))

    expect(onSeverityChange).toHaveBeenCalledWith('High')
  })
})
