import { DiffChip } from '@/components/FindingsTable'
import { SEVERITIES, SeverityChip } from '@/components/SeverityChip'
import type { DiffStatus } from '@/lib/diff'
import type { Finding } from '@/lib/api'

const riskStyles: Record<string, string> = {
  High: 'border-foreground bg-foreground text-background',
  Medium: 'border-foreground/50 bg-foreground/10 text-foreground',
  Low: 'border-border bg-transparent text-foreground',
}

interface ResultsPanelProps {
  riskLevel: string
  counts: Record<string, number>
  findings: Finding[]
  severity: string
  onSeverityChange: (severity: string) => void
  engine?: string
  onEngineChange?: (engine: string) => void
  diff?: Record<number, DiffStatus>
}

export function ResultsPanel({
  riskLevel,
  counts,
  findings,
  severity,
  onSeverityChange,
  engine = '',
  onEngineChange,
  diff = {},
}: ResultsPanelProps) {
  const chipClass = (active: boolean) =>
    `inline-flex min-h-9 items-center rounded-md border px-3 text-[13px] font-medium transition-colors ${
      active
        ? 'border-primary bg-primary text-primary-foreground'
        : 'border-border bg-card text-foreground hover:bg-accent'
    }`

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter by severity"
        >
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
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onEngineChange ? (
            <select
              aria-label="Filter mobile findings by engine"
              value={engine}
              onChange={(event) => onEngineChange(event.target.value)}
              className="min-h-9 rounded-md border border-border bg-card px-2.5 text-[13px] text-foreground"
            >
              <option value="">All engines</option>
              <option value="mobsf">MobSF</option>
              <option value="androguard">Androguard</option>
              <option value="quark">Quark Engine</option>
            </select>
          ) : null}
          <span
            className={`badge ${
              riskStyles[riskLevel] ?? 'border-border bg-transparent text-muted-foreground'
            }`}
          >
            {riskLevel} risk (indicative)
          </span>
        </div>
      </div>

      {findings.length === 0 ? (
        <p className="rounded-md border border-dashed border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
          No findings to show.
        </p>
      ) : (
        <ul className="card divider-list overflow-hidden">
          {findings.map((finding) => (
            <li key={finding.id} className="p-4">
              <div className="flex flex-wrap items-center gap-2">
                <SeverityChip severity={finding.severity} />
                <DiffChip status={diff[finding.id]} />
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
                <span className="ml-auto text-xs text-muted-foreground">
                  {finding.category} · confidence {finding.confidence}
                </span>
              </div>
              <p className="mt-2 break-words text-sm font-medium leading-5 text-foreground">
                {finding.title}
              </p>
              {finding.description ? (
                <p className="mt-1 break-words text-[13px] leading-relaxed text-muted-foreground">
                  {finding.description}
                </p>
              ) : null}
              {finding.masvs_category ? (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  MASVS: {finding.masvs_category}
                </p>
              ) : null}
              {finding.file_path ? (
                <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">
                  {finding.file_path}
                </p>
              ) : null}
              {finding.recommendation ? (
                <p className="mt-2.5 rounded-md bg-secondary/70 px-3 py-2 text-xs leading-relaxed text-foreground">
                  <span className="font-semibold">Recommended fix:</span> {finding.recommendation}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
