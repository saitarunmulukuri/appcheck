import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Scan, SecurityAssessment, Summary } from '@/lib/api'
import { ScanDetailPage } from './ScanDetailPage'

const scan: Scan = {
  scan_id: 'scan-1',
  sha256: 'a'.repeat(64),
  filename: 'demo.apk',
  size_bytes: 2048,
  status: 'Completed',
  application_name: 'Demo App',
  package_name: 'com.example.demo',
  version_name: '1.0',
  version_code: 1,
  created_at: '2026-12-20T10:00:00Z',
  updated_at: '2026-12-20T10:01:00Z',
  severity_counts: { High: 1 },
}

const summary: Summary = {
  scan_id: scan.scan_id,
  label: 'indicative',
  risk_level: 'Medium',
  severity_counts: { High: 1 },
  triggering_findings: [],
}

const assessment: SecurityAssessment = {
  scan_id: scan.scan_id,
  label: 'indicative',
  rules: [],
  masvs_coverage: {},
}

function mockFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/summary')) {
        return new Response(JSON.stringify(summary), { status: 200 })
      }
      if (url.includes('/assessment')) {
        return new Response(JSON.stringify(assessment), { status: 200 })
      }
      if (url.includes('/findings')) {
        return new Response(
          JSON.stringify({
            items: [],
            total: 0,
            page: 1,
            page_size: 100,
            severity_counts: {},
          }),
          { status: 200 },
        )
      }
      if (url.includes('/api/v1/scans?')) {
        return new Response(JSON.stringify({ items: [scan], total: 1, page: 1, page_size: 100 }), {
          status: 200,
        })
      }
      return new Response(JSON.stringify(scan), { status: 200 })
    }),
  )
}

describe('ScanDetailPage tabs', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    window.location.hash = '#/'
  })

  it('moves between tabs with the arrow keys, Home and End', async () => {
    window.location.hash = '#/scans/scan-1'
    mockFetch()
    render(<ScanDetailPage scanId={scan.scan_id} />)

    const findings = await screen.findByRole('tab', { name: /^Findings/ })
    const assessmentTab = screen.getByRole('tab', { name: 'Assessment' })
    const details = screen.getByRole('tab', { name: 'Scan details' })

    expect(findings).toHaveAttribute('aria-selected', 'true')
    findings.focus()

    await userEvent.keyboard('{ArrowRight}')
    expect(assessmentTab).toHaveAttribute('aria-selected', 'true')
    expect(assessmentTab).toHaveFocus()
    expect(screen.getByRole('tabpanel', { name: 'Assessment' })).toBeInTheDocument()

    await userEvent.keyboard('{ArrowRight}')
    expect(details).toHaveAttribute('aria-selected', 'true')
    expect(details).toHaveFocus()

    await userEvent.keyboard('{ArrowRight}')
    expect(findings).toHaveAttribute('aria-selected', 'true')
    expect(findings).toHaveFocus()

    await userEvent.keyboard('{End}')
    expect(details).toHaveAttribute('aria-selected', 'true')

    await userEvent.keyboard('{Home}')
    expect(findings).toHaveAttribute('aria-selected', 'true')
  })

  it('opens the tab named in the URL', async () => {
    window.location.hash = '#/scans/scan-1?tab=assessment'
    mockFetch()
    render(<ScanDetailPage scanId={scan.scan_id} />)

    const assessmentTab = await screen.findByRole('tab', { name: 'Assessment' })
    await screen.findByRole('tabpanel', { name: 'Assessment' })
    expect(assessmentTab).toHaveAttribute('aria-selected', 'true')
  })
})
