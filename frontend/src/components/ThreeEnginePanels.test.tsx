import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { EngineStatusGrid } from '@/components/EngineStatusGrid'
import { FindingRelationshipGraph } from '@/components/FindingRelationshipGraph'
import { PermissionsPanel } from '@/components/PermissionsPanel'
import type {
  FindingGraphResponse,
  PermissionObservation,
  Scan,
  ScanEngine,
  Summary,
} from '@/lib/api'
import { ScanDetailPage } from '@/pages/ScanDetailPage'

const sampleEngines: ScanEngine[] = [
  {
    engine_name: 'mobsf',
    engine_version: '4.7.1',
    status: 'UNAVAILABLE',
    started_at: null,
    completed_at: null,
    duration_ms: 120,
    finding_count: 0,
    error_message: 'MobSF service unavailable',
    warnings: [],
    metadata: {},
  },
  {
    engine_name: 'androguard',
    engine_version: '4.1.4',
    status: 'COMPLETED',
    started_at: '2026-12-24T08:00:00Z',
    completed_at: '2026-12-24T08:00:01Z',
    duration_ms: 450,
    finding_count: 5,
    error_message: null,
    warnings: [],
    metadata: {},
  },
  {
    engine_name: 'quark',
    engine_version: '26.12.1',
    status: 'COMPLETED',
    started_at: '2026-12-24T08:00:00Z',
    completed_at: '2026-12-24T08:00:04Z',
    duration_ms: 3900,
    finding_count: 2,
    error_message: null,
    warnings: [],
    metadata: {},
  },
]

const samplePermissions: PermissionObservation[] = [
  {
    id: 1,
    permission_name: 'android.permission.CAMERA',
    declared: true,
    granted: null,
    runtime_observed: false,
    sensitive: true,
    purpose: 'Captures photos or video via the device camera.',
    api_usage_detected: true,
    code_evidence: 'Lcom/demo/Main;->openCamera',
    recommended_action: 'Ensure user interaction precedes camera capture.',
    source_engines: ['androguard'],
  },
]

const sampleGraph: FindingGraphResponse = {
  scan_id: 'scan-3eng',
  nodes: [
    {
      id: 101,
      title: 'Weak cipher ECB mode',
      severity: 'High',
      confidence: 'High',
      category: 'code',
      source: 'androguard',
      contributing_engines: ['androguard', 'mobsf'],
      masvs_category: 'MASVS-CRYPTO-1',
      affected_component: null,
      affected_class: 'Lcom/demo/Main;',
      affected_method: 'encrypt',
      file_path: 'com/demo/Main',
      evidence: 'AES/ECB/PKCS5Padding in Main->encrypt',
      recommendation: 'Use AES/GCM/NoPadding.',
      references: ['CWE-327'],
    },
    {
      id: 102,
      title: 'WebView JavaScript enabled',
      severity: 'Medium',
      confidence: 'Medium',
      category: 'code',
      source: 'quark',
      contributing_engines: ['quark'],
      masvs_category: 'MASVS-PLATFORM-2',
      affected_component: null,
      affected_class: 'Lcom/demo/Main;',
      affected_method: 'initWeb',
      file_path: 'com/demo/Main',
      evidence: 'setJavaScriptEnabled',
      recommendation: 'Restrict origins loaded in WebView.',
      references: [],
    },
  ],
  edges: [
    {
      id: 1,
      source_finding_id: 101,
      target_finding_id: 102,
      relationship_type: 'shared_code_location',
      confidence: 'Medium',
      is_inferred: true,
      evidence: 'Both reference class com.demo.Main',
    },
  ],
  has_relationships: true,
  truncated: false,
}

describe('Three-engine frontend components', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    window.location.hash = '#/'
  })

  it('renders engine status cards and partial completeness indicator', () => {
    render(<EngineStatusGrid engines={sampleEngines} scanCompleteness="partial" />)

    expect(screen.getByText('MobSF')).toBeInTheDocument()
    expect(screen.getByText('Androguard')).toBeInTheDocument()
    expect(screen.getByText('Quark Engine')).toBeInTheDocument()
    expect(screen.getByText('Partial analysis (2/3)')).toBeInTheDocument()
    expect(screen.getByText('MobSF service unavailable')).toBeInTheDocument()
    expect(screen.getByText('4.1.4')).toBeInTheDocument()
    expect(screen.getByText('26.12.1')).toBeInTheDocument()
  })

  it('renders informational privacy permissions separately from vulnerabilities', () => {
    render(
      <PermissionsPanel
        permissions={samplePermissions}
        note="Static permission declarations do not prove runtime access."
      />,
    )

    expect(screen.getByText('android.permission.CAMERA')).toBeInTheDocument()
    expect(screen.getByText('Sensitive')).toBeInTheDocument()
    expect(screen.getByText('Granted: Unknown (static only)')).toBeInTheDocument()
    expect(screen.getByText('Runtime access: Not observed')).toBeInTheDocument()
    expect(screen.getByText('Lcom/demo/Main;->openCamera')).toBeInTheDocument()
  })

  it('filters relationship graph nodes by severity and engine and handles empty edges', async () => {
    const noRelGraph: FindingGraphResponse = {
      ...sampleGraph,
      edges: [],
      has_relationships: false,
    }
    render(<FindingRelationshipGraph graph={noRelGraph} />)

    expect(
      screen.getByText(/No evidence-backed relationships were found between matching findings/),
    ).toBeInTheDocument()

    await userEvent.selectOptions(screen.getByLabelText('Filter graph by engine'), 'quark')
    expect(screen.getByText('WebView JavaScript enabled')).toBeInTheDocument()
    expect(screen.queryByText('Weak cipher ECB mode')).not.toBeInTheDocument()
  })

  it('clicks a graph node to display evidence and remediation details', async () => {
    render(<FindingRelationshipGraph graph={sampleGraph} />)

    await userEvent.click(screen.getByRole('button', { name: /Weak cipher ECB mode/ }))

    expect(screen.getByText('AES/ECB/PKCS5Padding in Main->encrypt')).toBeInTheDocument()
    expect(screen.getByText('Use AES/GCM/NoPadding.')).toBeInTheDocument()
    expect(screen.getByText(/Both reference class com.demo.Main/)).toBeInTheDocument()
  })

  it('shows partial scan warning, grade and engine cards on ScanDetailPage', async () => {
    const partialScan: Scan = {
      scan_id: 'scan-partial-1',
      sha256: 'f'.repeat(64),
      filename: 'fixture.apk',
      size_bytes: 3129,
      status: 'Partial',
      application_name: 'Fixture App',
      package_name: 'com.appcheck.fixture',
      version_name: '1.0.3',
      version_code: 3,
      risk_score: 89,
      risk_grade: 'B',
      risk_level: 'Medium',
      scan_completeness: 'partial',
      created_at: '2026-12-24T08:00:00Z',
      updated_at: '2026-12-24T08:01:00Z',
      severity_counts: { Critical: 0, High: 1, Medium: 1, Low: 0, Info: 0 },
    }
    const summary: Summary = {
      scan_id: partialScan.scan_id,
      label: 'indicative risk level',
      risk_level: 'Medium',
      score: 89,
      grade: 'B',
      severity_counts: { Critical: 0, High: 1, Medium: 1, Low: 0, Info: 0 },
      engine_contributions: { androguard: 1, quark: 1 },
      scan_completeness: 'partial',
      completed_engines: 2,
      total_engines: 3,
      triggering_findings: [],
    }

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/summary')) return new Response(JSON.stringify(summary), { status: 200 })
        if (url.includes('/engines'))
          return new Response(
            JSON.stringify({
              scan_id: partialScan.scan_id,
              scan_status: 'Partial',
              scan_completeness: 'partial',
              engines: sampleEngines,
            }),
            { status: 200 },
          )
        if (url.includes('/permissions'))
          return new Response(
            JSON.stringify({
              scan_id: partialScan.scan_id,
              note: 'Static declarations only.',
              items: samplePermissions,
            }),
            { status: 200 },
          )
        if (url.includes('/graph'))
          return new Response(JSON.stringify(sampleGraph), { status: 200 })
        if (url.includes('/findings'))
          return new Response(
            JSON.stringify({ items: [], total: 0, page: 1, page_size: 100, severity_counts: {} }),
            { status: 200 },
          )
        if (url.includes('/api/v1/scans?'))
          return new Response(
            JSON.stringify({ items: [partialScan], total: 1, page: 1, page_size: 100 }),
            { status: 200 },
          )
        return new Response(JSON.stringify(partialScan), { status: 200 })
      }),
    )

    window.location.hash = '#/scans/scan-partial-1'
    render(<ScanDetailPage scanId={partialScan.scan_id} />)

    expect(
      await screen.findByText(/Partial multi-engine scan \(2 of 3 engines completed\)/),
    ).toBeInTheDocument()
    expect(screen.getByText('Grade B · Risk 89/100')).toBeInTheDocument()
    expect(screen.getByText('Quark Engine')).toBeInTheDocument()
    expect(screen.getByText('android.permission.CAMERA')).toBeInTheDocument()
  })
})
