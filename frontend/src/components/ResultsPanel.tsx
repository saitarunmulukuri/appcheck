import { DiffChip } from '@/components/FindingsTable'
import { SEVERITIES, SeverityChip, SeverityTile } from '@/components/SeverityChip'
import type { DiffStatus } from '@/lib/diff'
import type { Finding } from '@/lib/api'

const riskStyles: Record<string, string> = {
  High: 'border-red-300 bg-red-100 text-red-700',
  Medium: 'border-yellow-300 bg-yellow-100 text-yellow-800',
  Low: 'border-green-300 bg-green-100 text-green-700',
}

interface ResultsPanelProps {
  riskLevel: string
  counts: Record<string, number>
  findings: Finding[]
  severity: string
  onSeverityChange: (severity: string) => void
  diff?: Record<number, DiffStatus>
}

export function ResultsPanel({
  riskLevel,
  counts,
  findings,
  severity,
  onSeverityChange,
  diff = {},
}: ResultsPanelProps) {
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={`rounded-xl border px-4 py-2 text-lg font-semibold ${
            riskStyles[riskLevel] ?? 'border-border bg-secondary'
          }`}
        >
          {riskLevel} risk <span className="text-sm font-normal">(indicative)</span>
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {SEVERITIES.map((level) => (
          <SeverityTile key={level} severity={level} count={counts[level] ?? 0} />
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => onSeverityChange('')}
          className={`min-h-11 rounded-full border px-4 text-sm ${
            severity === ''
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border bg-background'
          }`}
        >
          All
        </button>
        {SEVERITIES.map((level) => (
          <button
            key={level}
            onClick={() => onSeverityChange(level)}
            className={`min-h-11 rounded-full border px-4 text-sm ${
              severity === level
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-background'
            }`}
          >
            {level} ({counts[level] ?? 0})
          </button>
        ))}
      </div>

      {findings.length === 0 ? (
        <p className="text-sm text-muted-foreground">No findings to show.</p>
      ) : (
        <ul className="space-y-3">
          {findings.map((finding) => (
            <li key={finding.id} className="rounded-xl border border-border p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <SeverityChip severity={finding.severity} />
                <DiffChip status={diff[finding.id]} />
                <span className="text-xs text-muted-foreground">
                  {finding.category} · confidence {finding.confidence}
                </span>
              </div>
              <p className="break-words font-medium">{finding.title}</p>
              {finding.masvs_category ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  MASVS: {finding.masvs_category}
                </p>
              ) : null}
              {finding.file_path ? (
                <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
                  {finding.file_path}
                </p>
              ) : null}
              {finding.recommendation ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">Recommended fix:</span>{' '}
                  {finding.recommendation}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
