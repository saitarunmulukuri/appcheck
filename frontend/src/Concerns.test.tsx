import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { EngineCoverage } from './Concerns'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('does not turn missing results into a score or chart', () => {
  render(<EngineCoverage />)
  expect(screen.getAllByText('Not run')).toHaveLength(3)
  expect(screen.getByText(/Unscored/)).toBeInTheDocument()
  expect(screen.queryByRole('img')).toBeNull()
})

it('runs all 3 engines on an installed package and displays returned results', async () => {
  const channel = {
    onmessage: null as null | ((e: { data: string }) => void),
    postMessage: vi.fn((cmd: string) => {
      if (cmd === 'stage-app:com.example.demo') {
        channel.onmessage?.({
          data: JSON.stringify({ name: 'demo.apk', path: '/apk-selection/1' }),
        })
      }
    }),
  }
  vi.stubGlobal('AppCheckAndroid', channel)

  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.startsWith('/apk-selection/')) {
        return new Response(new Uint8Array([80, 75, 3, 4]), { status: 200 })
      }
      if (url.endsWith('/engines')) {
        return new Response(
          JSON.stringify({
            scan_id: 'scan-3e',
            scan_status: 'Completed',
            scan_completeness: 'complete',
            engines: [
              {
                engine_name: 'mobsf',
                engine_version: '4.7.1',
                status: 'COMPLETED',
                duration_ms: 800,
                finding_count: 1,
                error_message: null,
                warnings: [],
                metadata: {},
              },
              {
                engine_name: 'androguard',
                engine_version: '4.1.4',
                status: 'COMPLETED',
                duration_ms: 120,
                finding_count: 1,
                error_message: null,
                warnings: [],
                metadata: {},
              },
              {
                engine_name: 'quark',
                engine_version: '26.12.1',
                status: 'COMPLETED',
                duration_ms: 2100,
                finding_count: 0,
                error_message: null,
                warnings: [],
                metadata: {},
              },
            ],
          }),
          { status: 200 },
        )
      }
      if (url.endsWith('/summary')) {
        return new Response(
          JSON.stringify({
            scan_id: 'scan-3e',
            label: 'indicative',
            risk_level: 'Medium',
            score: 89,
            grade: 'B',
            severity_counts: { High: 1 },
            scan_completeness: 'complete',
            completed_engines: 3,
            total_engines: 3,
            triggering_findings: [],
          }),
          { status: 200 },
        )
      }
      if (url.includes('/findings')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 1,
                scan_id: 'scan-3e',
                title: 'Debuggable build',
                description: '',
                severity: 'High',
                confidence: 'High',
                category: 'manifest',
                masvs_category: null,
                evidence: null,
                file_path: 'AndroidManifest.xml',
                recommendation: 'Disable debuggable.',
                verification_status: 'automated',
                source: 'androguard',
                contributing_engines: ['mobsf', 'androguard'],
              },
            ],
            total: 1,
            page: 1,
            page_size: 100,
            severity_counts: { High: 1 },
          }),
          { status: 200 },
        )
      }
      return new Response(
        JSON.stringify({
          scan_id: 'scan-3e',
          sha256: 'a'.repeat(64),
          filename: 'demo.apk',
          size_bytes: 4,
          status: 'Completed',
          application_name: 'Demo',
          package_name: 'com.example.demo',
          version_name: '1.0',
          version_code: 1,
          created_at: '2026-12-24T08:00:00Z',
          updated_at: '2026-12-24T08:00:02Z',
        }),
        { status: 200 },
      )
    }),
  )

  const xhrMock = {
    open: vi.fn(),
    setRequestHeader: vi.fn(),
    send: vi.fn(function (this: {
      status: number
      responseText: string
      onload: (() => void) | null
    }) {
      this.status = 202
      this.responseText = JSON.stringify({ scan_id: 'scan-3e', status: 'Queued' })
      this.onload?.()
    }),
    upload: { onprogress: null },
    status: 202,
    responseText: '',
    onload: null as null | (() => void),
    onerror: null,
    ontimeout: null,
    onabort: null,
    timeout: 0,
  }
  vi.stubGlobal(
    'XMLHttpRequest',
    vi.fn(() => xhrMock),
  )

  const onLinked = vi.fn()
  render(<EngineCoverage pkg="com.example.demo" onScanLinked={onLinked} />)
  fireEvent.click(screen.getByRole('button', { name: 'Run 3-engine scan' }))

  expect(await screen.findByText(/Grade B/)).toBeInTheDocument()
  expect(screen.getByRole('img', { name: /Safety score 89 out of 100/i })).toBeInTheDocument()
  expect(screen.getByText(/0 · High risk/)).toBeInTheDocument()
  expect(screen.getByText(/100 · Safe/)).toBeInTheDocument()
  expect(screen.getByText(/2 raw engine matches → 1 unique findings/i)).toBeInTheDocument()
  expect(screen.getByText(/Debuggable build/)).toBeInTheDocument()
  expect(screen.getAllByText(/Completed/).length).toBeGreaterThanOrEqual(3)
  expect(onLinked).toHaveBeenCalledWith('scan-3e')
})

it('reveals findings progressively when clicking Show more', async () => {
  const manyFindings = Array.from({ length: 18 }, (_, i) => ({
    id: i + 1,
    scan_id: 'scan-many',
    title: `Finding item ${i + 1}`,
    description: '',
    severity: i % 3 === 0 ? 'High' : i % 3 === 1 ? 'Medium' : 'Low',
    confidence: 'High',
    category: 'code',
    masvs_category: null,
    evidence: null,
    file_path: 'Main.java',
    recommendation: 'Fix it.',
    verification_status: 'automated',
    source: 'androguard',
  }))

  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/engines')) {
        return new Response(
          JSON.stringify({ scan_id: 'scan-many', scan_status: 'Completed', scan_completeness: 'complete', engines: [] }),
          { status: 200 },
        )
      }
      if (url.endsWith('/summary')) {
        return new Response(
          JSON.stringify({
            scan_id: 'scan-many',
            label: 'indicative',
            risk_level: 'High',
            score: 40,
            grade: 'F',
            severity_counts: { High: 6, Medium: 6, Low: 6 },
            triggering_findings: [],
          }),
          { status: 200 },
        )
      }
      if (url.includes('/findings')) {
        return new Response(
          JSON.stringify({ items: manyFindings, total: 18, page: 1, page_size: 100, severity_counts: {} }),
          { status: 200 },
        )
      }
      return new Response(
        JSON.stringify({
          scan_id: 'scan-many',
          sha256: 'b'.repeat(64),
          filename: 'many.apk',
          size_bytes: 10,
          status: 'Completed',
          created_at: '2026-12-24T08:00:00Z',
          updated_at: '2026-12-24T08:00:02Z',
        }),
        { status: 200 },
      )
    }),
  )

  render(<EngineCoverage initialScanId="scan-many" />)
  expect(await screen.findByText('Finding item 5')).toBeInTheDocument()
  expect(screen.queryByText('Finding item 6')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: /Show 10 more \(5 of 18\)/i }))
  expect(screen.getByText('Finding item 15')).toBeInTheDocument()
  expect(screen.queryByText('Finding item 16')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: /Show 3 more \(15 of 18\)/i }))
  expect(screen.getByText('Finding item 18')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: /Show less/i }))
  expect(screen.queryByText('Finding item 6')).toBeNull()
})
