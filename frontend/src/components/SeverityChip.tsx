export const SEVERITIES = ['Critical', 'High', 'Medium', 'Low', 'Info'] as const

const chipStyles: Record<string, string> = {
  Critical: 'border-red-300 bg-red-100 text-red-700',
  High: 'border-orange-300 bg-orange-100 text-orange-700',
  Medium: 'border-yellow-300 bg-yellow-100 text-yellow-800',
  Low: 'border-green-300 bg-green-100 text-green-700',
  Info: 'border-slate-300 bg-slate-100 text-slate-600',
}

const tileStyles: Record<string, string> = {
  Critical: 'border-red-200 bg-red-50 text-red-700',
  High: 'border-orange-200 bg-orange-50 text-orange-700',
  Medium: 'border-yellow-200 bg-yellow-50 text-yellow-800',
  Low: 'border-green-200 bg-green-50 text-green-700',
  Info: 'border-slate-200 bg-slate-50 text-slate-600',
}

export function SeverityChip({ severity }: { severity: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
        chipStyles[severity] ?? ''
      }`}
    >
      {severity}
    </span>
  )
}

export function SeverityTile({ severity, count }: { severity: string; count: number }) {
  return (
    <div className={`rounded-xl border p-3 text-center ${tileStyles[severity] ?? ''}`}>
      <p className="text-2xl font-semibold">{count}</p>
      <p className="text-xs">{severity}</p>
    </div>
  )
}
