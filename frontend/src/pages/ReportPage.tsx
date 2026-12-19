import { useEffect, useState } from 'react'

import { SeverityChip } from '@/components/SeverityChip'
import { type Finding, type Scan, type Summary, getFindings, getScan, getSummary } from '@/lib/api'

const riskStyles: Record<string, string> = {
  High: 'border-red-300 bg-red-100 text-red-700',
  Medium: 'border-yellow-300 bg-yellow-100 text-yellow-800',
  Low: 'border-green-300 bg-green-100 text-green-700',
}

interface ReportPageProps {
  scanId: string
  onBack: () => void
}

export function ReportPage({ scanId, onBack }: ReportPageProps) {
  const [scan, setScan] = useState<Scan | null>(null)
  const [summary, setSummary] = useState<Summary | null>(null)
  const [findings, setFindings] = useState<Finding[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const [scanData, summaryData, findingData] = await Promise.all([
          getScan(scanId),
          getSummary(scanId),
          getFindings(scanId),
        ])
        if (!cancelled) {
          setScan(scanData)
          setSummary(summaryData)
          setFindings(findingData.items)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load the report')
        }
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [scanId])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-3 print:hidden">
        <button
          onClick={onBack}
          className="min-h-11 rounded-lg border border-border bg-card px-4 text-sm"
        >
          Back
        </button>
        <button
          onClick={() => window.print()}
          className="min-h-11 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          Print / Save as PDF
        </button>
      </div>

      {error ? <p className="break-words text-sm text-destructive">{error}</p> : null}

      <article className="space-y-6 rounded-2xl border border-border bg-card p-4 text-foreground shadow-sm sm:p-8 print:border-0 print:shadow-none">
        <header className="space-y-2">
          <h2 className="text-2xl font-semibold">PayShield security report</h2>
          <p className="text-sm text-muted-foreground">
            Automated indicators only - this report cannot prove an application is secure.
          </p>
        </header>

        {scan ? (
          <section>
            <h3 className="mb-2 text-lg font-medium">Application</h3>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">File</dt>
                <dd className="break-words">{scan.filename}</dd>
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
            </dl>
          </section>
        ) : null}

        {summary ? (
          <section>
            <h3 className="mb-2 text-lg font-medium">Indicative risk level</h3>
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={`rounded-xl border px-4 py-2 text-lg font-semibold ${
                  riskStyles[summary.risk_level] ?? 'border-border bg-secondary'
                }`}
              >
                {summary.risk_level} risk <span className="text-sm font-normal">(indicative)</span>
              </span>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Rule: High if any Critical or 3+ High; Medium if any High or 5+ Medium; Low otherwise.
            </p>
          </section>
        ) : null}

        <section>
          <h3 className="mb-2 text-lg font-medium">Findings ({findings.length})</h3>
          <ul className="space-y-3 text-sm">
            {findings.map((finding) => (
              <li key={finding.id} className="break-words border-b border-border pb-2">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <SeverityChip severity={finding.severity} />
                  <span className="font-medium">{finding.title}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {finding.category} · confidence {finding.confidence}
                  {finding.file_path ? ` · ${finding.file_path}` : ''}
                </p>
                {finding.description ? <p className="mt-1">{finding.description}</p> : null}
                {finding.recommendation ? (
                  <p className="mt-1 text-xs">
                    <span className="font-medium">Recommended fix:</span> {finding.recommendation}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3 className="mb-2 text-lg font-medium">Limitations</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>Static analysis only; runtime behaviour is not observed.</li>
            <li>
              Some checks (reputation, tracker intelligence) were unavailable because the scanner
              has no internet access.
            </li>
            <li>Findings are indicators with confidence levels, not proof of a breach.</li>
            <li>Secrets and tracker findings need manual verification.</li>
          </ul>
        </section>
      </article>
    </div>
  )
}
