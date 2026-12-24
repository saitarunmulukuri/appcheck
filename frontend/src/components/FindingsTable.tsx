import { useState } from 'react'
import { FileDown, Search } from 'lucide-react'

import { SEVERITIES, SeverityChip } from '@/components/SeverityChip'
import type { DiffStatus } from '@/lib/diff'
import type { Finding } from '@/lib/api'

const diffStyles: Record<DiffStatus, string> = {
  New: 'border-foreground bg-foreground text-background',
  Changed: 'border-foreground/50 bg-foreground/10 text-foreground',
  Unchanged: 'border-border bg-transparent text-muted-foreground',
}

export function DiffChip({ status }: { status: DiffStatus | undefined }) {
  if (!status) {
    return <span className="text-xs text-muted-foreground">-</span>
  }
  return <span className={`badge ${diffStyles[status]}`}>{status}</span>
}

interface FindingsTableProps {
  findings: Finding[]
  counts: Record<string, number>
  severity: string
  onSeverityChange: (severity: string) => void
  engine?: string
  onEngineChange?: (engine: string) => void
  onExport: () => void
  exportDisabled: boolean
  diff?: Record<number, DiffStatus>
}

export function FindingsTable({
  findings,
  counts,
  severity,
  onSeverityChange,
  engine = '',
  onEngineChange,
  onExport,
  exportDisabled,
  diff = {},
}: FindingsTableProps) {
  const [search, setSearch] = useState('')

  const query = search.trim().toLowerCase()
  const visible = findings.filter((finding) => {
    if (engine) {
      const engines =
        finding.contributing_engines && finding.contributing_engines.length > 0
          ? finding.contributing_engines
          : [finding.source]
      if (!engines.includes(engine)) return false
    }
    if (!query) return true
    return [
      finding.title,
      finding.category,
      finding.file_path ?? '',
      finding.severity,
      finding.description,
      finding.source,
    ]
      .join(' ')
      .toLowerCase()
      .includes(query)
  })

  const chipClass = (active: boolean) =>
    `inline-flex min-h-9 items-center rounded-md border px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${
      active
        ? 'border-primary bg-primary text-primary-foreground'
        : 'border-border bg-card text-foreground hover:bg-accent'
    }`

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-5">
        <div>
          <h2 className="card-title">Findings</h2>
          <p className="card-description">
            {findings.length} shown{query ? ' after search' : ''}. Automated indicators with a
            confidence level.
          </p>
        </div>
        <button
          type="button"
          onClick={onExport}
          disabled={exportDisabled}
          className="btn btn-primary btn-sm"
        >
          <FileDown className="h-4 w-4" aria-hidden="true" />
          Export Report
        </button>
      </div>

      <div className="space-y-4 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by severity">
          <button
            type="button"
            onClick={() => onSeverityChange('')}
            className={chipClass(severity === '')}
          >
            All
          </button>
          {SEVERITIES.map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => onSeverityChange(level)}
              className={chipClass(severity === level)}
            >
              {level} ({counts[level] ?? 0})
            </button>
          ))}
          {onEngineChange ? (
            <select
              aria-label="Filter findings by engine"
              value={engine}
              onChange={(event) => onEngineChange(event.target.value)}
              className="ml-auto min-h-9 rounded-md border border-border bg-card px-2.5 text-[13px] text-foreground"
            >
              <option value="">All engines</option>
              <option value="mobsf">MobSF</option>
              <option value="androguard">Androguard</option>
              <option value="quark">Quark Engine</option>
            </select>
          ) : null}
        </div>

        <label className="flex min-h-10 items-center gap-2 rounded-md border border-input bg-card px-3 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search findings"
            aria-label="Search findings"
            className="w-full bg-transparent py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground/75"
          />
        </label>

        {visible.length === 0 ? (
          <p className="rounded-md border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
            No findings match.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
                  <th className="py-2 pr-3 font-semibold">Severity</th>
                  <th className="py-2 pr-3 font-semibold">Diff</th>
                  <th className="py-2 pr-3 font-semibold">Finding</th>
                  <th className="py-2 pr-3 font-semibold">Category</th>
                  <th className="py-2 pr-3 font-semibold">Confidence</th>
                  <th className="py-2 pr-3 font-semibold">File</th>
                  <th className="py-2 font-semibold">Recommended fix</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((finding) => (
                  <tr key={finding.id} className="border-b border-border align-top last:border-b-0">
                    <td className="py-3 pr-3">
                      <SeverityChip severity={finding.severity} />
                    </td>
                    <td className="py-3 pr-3">
                      <DiffChip status={diff[finding.id]} />
                    </td>
                    <td className="max-w-64 py-3 pr-3">
                      <details>
                        <summary className="cursor-pointer font-medium leading-5 text-foreground">
                          {finding.title}
                        </summary>
                        <p className="mt-1 text-xs text-muted-foreground">{finding.description}</p>
                        {finding.evidence ? (
                          <p className="mt-1 break-all rounded border border-border bg-secondary/40 p-1.5 font-mono text-[11px] text-muted-foreground">
                            {finding.evidence}
                          </p>
                        ) : null}
                      </details>
                      {finding.masvs_category ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {finding.masvs_category}
                        </p>
                      ) : null}
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {(finding.contributing_engines && finding.contributing_engines.length > 0
                          ? finding.contributing_engines
                          : [finding.source]
                        ).map((eng) => (
                          <span
                            key={eng}
                            className="rounded border border-border bg-secondary/60 px-1.5 py-0.5 font-mono text-[10px] text-foreground"
                          >
                            {eng}
                          </span>
                        ))}
                        <span className="text-xs text-muted-foreground">
                          {finding.verification_status === 'needs_manual_review'
                            ? '· manual review'
                            : '· static indicator'}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-muted-foreground">{finding.category}</td>
                    <td className="py-3 pr-3 text-muted-foreground">{finding.confidence}</td>
                    <td className="max-w-48 break-all py-3 pr-3 font-mono text-xs text-muted-foreground">
                      {finding.file_path ?? '-'}
                    </td>
                    <td className="max-w-64 py-3 text-xs leading-relaxed text-muted-foreground">
                      {finding.recommendation ?? '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}
