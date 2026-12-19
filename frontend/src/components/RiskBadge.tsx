const styles: Record<string, string> = {
  High: 'border-red-700 bg-red-950 text-red-200',
  Medium: 'border-amber-600 bg-amber-950 text-amber-200',
  Low: 'border-emerald-600 bg-emerald-950 text-emerald-200',
}

export function RiskBadge({ level }: { level: string }) {
  return (
    <span
      className={`inline-flex min-h-9 items-center rounded-md border px-3 text-base font-semibold ${
        styles[level] ?? 'border-border bg-secondary text-secondary-foreground'
      }`}
    >
      {level} risk
    </span>
  )
}
