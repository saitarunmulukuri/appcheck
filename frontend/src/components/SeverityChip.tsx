export const SEVERITIES = ['Critical', 'High', 'Medium', 'Low', 'Info'] as const

const chipStyles: Record<string, string> = {
  Critical: 'border-foreground bg-foreground text-background',
  High: 'border-foreground/60 bg-foreground/15 text-foreground',
  Medium: 'border-foreground/35 bg-foreground/[0.07] text-foreground',
  Low: 'border-border bg-transparent text-foreground',
  Info: 'border-border bg-transparent text-muted-foreground',
}

const tileStyles: Record<string, string> = {
  Critical: 'border-foreground bg-foreground text-background',
  High: 'border-foreground/50 bg-foreground/10 text-foreground',
  Medium: 'border-foreground/30 bg-foreground/[0.05] text-foreground',
  Low: 'border-border bg-transparent text-foreground',
  Info: 'border-border bg-transparent text-muted-foreground',
}

const dotStyles: Record<string, string> = {
  Critical: 'bg-foreground',
  High: 'bg-foreground/75',
  Medium: 'bg-foreground/50',
  Low: 'bg-foreground/30',
  Info: 'bg-foreground/15',
}

export function severityDotClass(severity: string): string {
  return dotStyles[severity] ?? 'bg-foreground/15'
}

export function SeverityChip({ severity }: { severity: string }) {
  return (
    <span
      className={`badge ${chipStyles[severity] ?? 'border-border bg-transparent text-muted-foreground'}`}
    >
      {severity}
    </span>
  )
}

export function SeverityTile({ severity, count }: { severity: string; count: number }) {
  return (
    <div
      className={`border px-2 py-2.5 text-center sm:px-3 sm:py-3 ${
        tileStyles[severity] ?? 'border-border bg-secondary text-foreground'
      }`}
    >
      <p className="font-mono text-lg font-semibold leading-6 tabular-nums sm:text-xl">{count}</p>
      <p className="mt-0.5 text-[10.5px] font-medium uppercase tracking-[0.06em] leading-4 sm:text-[11px]">
        {severity}
      </p>
    </div>
  )
}
