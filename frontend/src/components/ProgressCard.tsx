import { Check, Loader2 } from 'lucide-react'

const STEPS = ['Queued', 'Validating', 'Scanning', 'Processing findings', 'Completed'] as const

function stepIndex(status: string): number {
  switch (status) {
    case 'Queued':
      return 0
    case 'Validating':
      return 1
    case 'Scanning':
      return 2
    case 'Processing findings':
      return 3
    case 'Completed':
    case 'Partial':
      return 4
    default:
      return -1
  }
}

function badgeLabel(status: string): string {
  if (status === 'Queued') {
    return 'Queued'
  }
  if (status === 'Completed') {
    return 'Completed'
  }
  if (status === 'Partial') {
    return 'Partial'
  }
  if (status === 'Failed') {
    return 'Failed'
  }
  return 'In progress'
}

const badgeStyles: Record<string, string> = {
  Queued: 'border-border bg-transparent text-muted-foreground',
  'In progress': 'border-foreground/50 bg-transparent text-foreground',
  Completed: 'border-border bg-secondary text-foreground',
  Partial: 'border-amber-500/50 bg-amber-500/10 text-foreground',
  Failed: 'border-foreground bg-foreground text-background',
}

export function ProgressCard({ status }: { status: string }) {
  const current = stepIndex(status)
  const failed = status === 'Failed'
  const label = badgeLabel(status)

  return (
    <section className="card p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="card-title text-base">Scan progress</h2>
        <span className={`badge ${badgeStyles[label] ?? ''}`}>{label}</span>
      </div>

      {!failed && status !== 'Completed' ? (
        <div className="-mt-2 mb-4 h-0.5 w-full overflow-hidden bg-secondary" aria-hidden="true">
          <div className="h-full w-1/4 animate-indeterminate bg-foreground" />
        </div>
      ) : null}

      <ol className="space-y-3">
        {STEPS.map((step, index) => {
          const done = !failed && (index < current || (status === 'Completed' && index === current))
          const active = !failed && index === current && status !== 'Completed'
          return (
            <li key={step} className="flex items-center gap-3">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center border font-mono text-xs font-medium ${
                  done
                    ? 'border-foreground bg-foreground text-background'
                    : active
                      ? 'border-foreground bg-transparent text-foreground'
                      : 'border-border bg-transparent text-muted-foreground'
                }`}
              >
                {done ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : active ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                    data-testid="step-spinner"
                  />
                ) : (
                  index + 1
                )}
              </span>
              <span
                className={`text-sm ${
                  active
                    ? 'font-medium text-foreground'
                    : done
                      ? 'text-foreground'
                      : 'text-muted-foreground'
                }`}
              >
                {step}
              </span>
            </li>
          )
        })}
      </ol>

      {failed ? (
        <p className="mt-4 text-sm text-destructive">
          The scan failed. Upload the APK again to retry.
        </p>
      ) : null}
    </section>
  )
}
