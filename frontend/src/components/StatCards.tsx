import { SEVERITIES, SeverityChip } from '@/components/SeverityChip'
import { StatusBadge } from '@/components/StatusBadge'
import type { Scan } from '@/lib/api'

interface StatCardsProps {
  totalScans: number
  recent: Scan[]
  severityCounts: Record<string, number> | null
}

export function StatCards({ totalScans, recent, severityCounts }: StatCardsProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <h3 className="text-sm text-muted-foreground">Total scans</h3>
        <p className="mt-1 text-3xl font-semibold">{totalScans}</p>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <h3 className="mb-2 text-sm text-muted-foreground">Recent scans</h3>
        {recent.length === 0 ? (
          <p className="text-sm text-muted-foreground">No scans yet.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {recent.slice(0, 3).map((scan) => (
              <li key={scan.scan_id} className="flex items-center justify-between gap-2">
                <span className="truncate">{scan.filename}</span>
                <StatusBadge status={scan.status} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <h3 className="mb-2 text-sm text-muted-foreground">Severity counts</h3>
        {severityCounts === null ? (
          <p className="text-sm text-muted-foreground">Select a scan.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {SEVERITIES.map((level) => (
              <li key={level} className="flex items-center gap-1">
                <SeverityChip severity={level} />
                <span className="text-sm font-medium">{severityCounts[level] ?? 0}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
