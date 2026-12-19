import type { Finding } from '@/lib/api'

const SEVERITIES = ['Critical', 'High', 'Medium', 'Low', 'Info'] as const

const severityClass: Record<string, string> = {
  Critical: 'border-red-800 bg-red-950 text-red-300',
  High: 'border-orange-800 bg-orange-950 text-orange-300',
  Medium: 'border-amber-800 bg-amber-950 text-amber-300',
  Low: 'border-sky-800 bg-sky-950 text-sky-300',
  Info: 'border-slate-700 bg-slate-900 text-slate-300',
}

interface FindingsListProps {
  findings: Finding[]
  counts: Record<string, number>
  severity: string
  onSeverityChange: (severity: string) => void
}

function SeverityChip({ severity }: { severity: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${
        severityClass[severity] ?? ''
      }`}
    >
      {severity}
    </span>
  )
}

export function FindingsList({ findings, counts, severity, onSeverityChange }: FindingsListProps) {
  const filterButton = (value: string, label: string) => (
    <button
      key={value || 'all'}
      onClick={() => onSeverityChange(value)}
      className={`min-h-11 rounded-md border px-4 text-sm ${
        severity === value
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-border bg-background'
      }`}
    >
      {label}
    </button>
  )

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {filterButton('', 'All')}
        {SEVERITIES.map((level) => filterButton(level, `${level} (${counts[level] ?? 0})`))}
      </div>

      {findings.length === 0 ? (
        <p className="text-muted-foreground">No findings to show.</p>
      ) : (
        <>
          <ul data-testid="findings-cards" className="space-y-3 md:hidden">
            {findings.map((finding) => (
              <li key={finding.id} className="rounded-xl border border-border bg-card p-4">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <SeverityChip severity={finding.severity} />
                  <span className="text-xs text-muted-foreground">
                    {finding.category} · confidence {finding.confidence}
                  </span>
                </div>
                <p className="break-words font-medium">{finding.title}</p>
                {finding.file_path ? (
                  <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
                    {finding.file_path}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>

          <div data-testid="findings-table" className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-2">Severity</th>
                  <th className="py-2">Title</th>
                  <th className="py-2">Category</th>
                  <th className="py-2">Confidence</th>
                </tr>
              </thead>
              <tbody>
                {findings.map((finding) => (
                  <tr key={finding.id} className="border-t border-border align-top">
                    <td className="py-2">
                      <SeverityChip severity={finding.severity} />
                    </td>
                    <td className="py-2">
                      <p>{finding.title}</p>
                      {finding.file_path ? (
                        <p className="font-mono text-xs text-muted-foreground">
                          {finding.file_path}
                        </p>
                      ) : null}
                    </td>
                    <td className="py-2">{finding.category}</td>
                    <td className="py-2">{finding.confidence}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
