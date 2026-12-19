import { useState } from 'react'
import { FileText, Search } from 'lucide-react'

import { SEVERITIES, SeverityChip } from '@/components/SeverityChip'
import type { Finding } from '@/lib/api'

interface FindingsTableProps {
  findings: Finding[]
  counts: Record<string, number>
  severity: string
  onSeverityChange: (severity: string) => void
  onExport: () => void
  exportDisabled: boolean
}

export function FindingsTable({
  findings,
  counts,
  severity,
  onSeverityChange,
  onExport,
  exportDisabled,
}: FindingsTableProps) {
  const [search, setSearch] = useState('')

  const query = search.trim().toLowerCase()
  const visible = query
    ? findings.filter((finding) =>
        [finding.title, finding.category, finding.file_path ?? '', finding.severity]
          .join(' ')
          .toLowerCase()
          .includes(query),
      )
    : findings

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Findings</h2>
        <button
          onClick={onExport}
          disabled={exportDisabled}
          className="min-h-11 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          <FileText className="mr-2 inline h-4 w-4" aria-hidden="true" />
          Export Report
        </button>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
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

      <label className="mb-4 flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3">
        <Search className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search findings"
          aria-label="Search findings"
          className="w-full bg-transparent text-sm outline-none"
        />
      </label>

      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">No findings match.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-2 pr-3">Severity</th>
                <th className="py-2 pr-3">Finding</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Confidence</th>
                <th className="py-2 pr-3">File</th>
                <th className="py-2">Recommended fix</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((finding) => (
                <tr key={finding.id} className="border-t border-border align-top">
                  <td className="py-2 pr-3">
                    <SeverityChip severity={finding.severity} />
                  </td>
                  <td className="py-2 pr-3">{finding.title}</td>
                  <td className="py-2 pr-3">{finding.category}</td>
                  <td className="py-2 pr-3">{finding.confidence}</td>
                  <td className="max-w-48 break-all py-2 pr-3 font-mono text-xs">
                    {finding.file_path ?? '-'}
                  </td>
                  <td className="max-w-64 py-2 text-xs">{finding.recommendation ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
