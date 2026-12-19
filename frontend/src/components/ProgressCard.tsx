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
  if (status === 'Failed') {
    return 'Failed'
  }
  return 'In progress'
}

const badgeStyles: Record<string, string> = {
  Queued: 'border-slate-300 bg-slate-100 text-slate-700',
  'In progress': 'border-sky-300 bg-sky-100 text-sky-700',
  Completed: 'border-green-300 bg-green-100 text-green-700',
  Failed: 'border-red-300 bg-red-100 text-red-700',
}

export function ProgressCard({ status }: { status: string }) {
  const current = stepIndex(status)
  const failed = status === 'Failed'
  const label = badgeLabel(status)

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">Scan progress</h2>
        <span
          className={`rounded-full border px-3 py-1 text-xs font-medium ${badgeStyles[label] ?? ''}`}
        >
          {label}
        </span>
      </div>

      <ol className="space-y-3">
        {STEPS.map((step, index) => {
          const done = !failed && (index < current || (status === 'Completed' && index === current))
          const active = !failed && index === current && status !== 'Completed'
          return (
            <li key={step} className="flex items-center gap-3">
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs ${
                  done
                    ? 'border-green-300 bg-green-100 text-green-700'
                    : active
                      ? 'border-sky-300 bg-sky-100 text-sky-700'
                      : 'border-border bg-secondary text-muted-foreground'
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
                className={
                  active ? 'font-medium text-foreground' : done ? '' : 'text-muted-foreground'
                }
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
