import { useCallback, useEffect, useState } from 'react'

import { FindingsList } from '@/components/FindingsList'
import { RiskBadge } from '@/components/RiskBadge'
import { StatusBadge } from '@/components/StatusBadge'
import {
  type Finding,
  type Scan,
  type Summary,
  getFindings,
  getScan,
  getSummary,
  isTerminal,
} from '@/lib/api'

const ACTIVE_REFRESH_MS = 3000
const SEVERITIES = ['Critical', 'High', 'Medium', 'Low', 'Info'] as const

interface ScanDetailPageProps {
  scanId: string
  onBack: () => void
  onReport: (scanId: string) => void
}

export function ScanDetailPage({ scanId, onBack, onReport }: ScanDetailPageProps) {
  const [scan, setScan] = useState<Scan | null>(null)
  const [summary, setSummary] = useState<Summary | null>(null)
  const [findings, setFindings] = useState<Finding[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [severity, setSeverity] = useState('')
  const [error, setError] = useState('')

  const loadFindings = useCallback(
    async (filter: string) => {
      try {
        const page = await getFindings(scanId, filter || undefined)
        setFindings(page.items)
        setCounts(page.severity_counts)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load findings')
      }
    },
    [scanId],
  )

  const loadScan = useCallback(async () => {
    try {
      const [latest, risk] = await Promise.all([getScan(scanId), getSummary(scanId)])
      setScan(latest)
      setSummary(risk)
      return latest
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the scan')
      return null
    }
  }, [scanId])

  useEffect(() => {
    void loadScan().then((latest) => {
      if (latest && isTerminal(latest.status)) {
        void loadFindings('')
      }
    })
  }, [loadScan, loadFindings])

  useEffect(() => {
    if (!scan || isTerminal(scan.status)) {
      return
    }
    const timer = window.setInterval(async () => {
      const latest = await loadScan()
      if (latest && isTerminal(latest.status)) {
        await loadFindings(severity)
      }
    }, ACTIVE_REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [scan, loadScan, loadFindings, severity])

  const onSeverity = async (value: string) => {
    setSeverity(value)
    await loadFindings(value)
  }

  return (
    <div className="space-y-6">
      <button
        onClick={onBack}
        className="min-h-11 rounded-md border border-border px-4 text-sm print:hidden"
      >
        Back to scans
      </button>

      {error ? <p className="break-words text-sm text-red-300">{error}</p> : null}

      {scan ? (
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h2 className="break-words text-lg font-medium">{scan.filename}</h2>
            <StatusBadge status={scan.status} />
          </div>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Scan ID</dt>
              <dd className="break-all font-mono text-xs">{scan.scan_id}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">App</dt>
              <dd>{scan.application_name ?? 'unknown'}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Version</dt>
              <dd>
                {scan.version_name ?? 'unknown'}
                {scan.version_code !== null ? ` (${scan.version_code})` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">SHA-256</dt>
              <dd className="break-all font-mono text-xs">{scan.sha256}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Created</dt>
              <dd>{scan.created_at}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Updated</dt>
              <dd>{scan.updated_at}</dd>
            </div>
          </dl>
        </section>
      ) : null}

      {summary ? (
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
          <div className="mb-1 flex flex-wrap items-center gap-3">
            <RiskBadge level={summary.risk_level} />
            <span className="text-sm text-muted-foreground">{summary.label}</span>
          </div>
          <p className="mb-3 text-xs text-muted-foreground">
            High: any Critical or 3+ High. Medium: any High or 5+ Medium. Low otherwise.
          </p>
          <div className="flex flex-wrap gap-2">
            {SEVERITIES.map((level) => (
              <span key={level} className="rounded-md border border-border px-2 py-1 text-xs">
                {level}: {summary.severity_counts[level] ?? 0}
              </span>
            ))}
          </div>
          {summary.triggering_findings.length > 0 ? (
            <div className="mt-4">
              <h3 className="mb-2 text-sm font-medium">Triggering findings</h3>
              <ul className="space-y-2 text-sm">
                {summary.triggering_findings.map((finding) => (
                  <li key={finding.id} className="break-words">
                    <span className="text-muted-foreground">[{finding.severity}]</span>{' '}
                    {finding.title}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-medium">Findings</h2>
          <button
            onClick={() => onReport(scanId)}
            className="min-h-11 rounded-md border border-border px-4 text-sm print:hidden"
          >
            Report view
          </button>
        </div>
        <FindingsList
          findings={findings}
          counts={counts}
          severity={severity}
          onSeverityChange={(value) => void onSeverity(value)}
        />
      </section>
    </div>
  )
}
