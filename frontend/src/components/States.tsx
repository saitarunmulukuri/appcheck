import type { ReactNode } from 'react'
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react'

export function LoadingState({ label = 'Loading...' }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="card space-y-4 p-5 sm:p-6">
      <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.08em] text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        <span>{label}</span>
      </div>
      <div className="space-y-2.5" aria-hidden="true">
        <div className="h-3 w-1/3 animate-pulse bg-secondary" />
        <div className="h-3 w-2/3 animate-pulse bg-secondary" />
        <div className="h-3 w-1/2 animate-pulse bg-secondary" />
      </div>
    </div>
  )
}

export function ErrorNotice({
  message,
  onRetry,
  retryLabel = 'Retry',
}: {
  message: string
  onRetry?: () => void
  retryLabel?: string
}) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 border border-foreground/60 bg-secondary px-4 py-3.5 text-sm text-foreground sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="break-words leading-relaxed">{message}</span>
      </div>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="btn btn-secondary btn-sm shrink-0">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          {retryLabel}
        </button>
      ) : null}
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  headingLevel = 2,
}: {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
  /** Use 1 when the empty state is the whole page (no PageHeader above it). */
  headingLevel?: 1 | 2
}) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2'
  return (
    <div className="card flex flex-col items-center px-5 py-10 text-center sm:px-8">
      {icon ? (
        <span className="mb-3 flex h-11 w-11 items-center justify-center border border-border bg-secondary text-muted-foreground">
          {icon}
        </span>
      ) : null}
      <Heading className="font-mono text-[15px] font-semibold text-foreground">{title}</Heading>
      {description ? (
        <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  )
}

export function ErrorBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-3 border border-foreground/60 bg-secondary px-4 py-3 text-sm text-foreground"
    >
      <span className="min-w-0 break-words leading-relaxed">{message}</span>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 font-mono text-[11px] uppercase tracking-[0.06em] underline underline-offset-2"
        >
          Dismiss
        </button>
      ) : null}
    </div>
  )
}

export function InlineSpinner({ label }: { label: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      {label}
    </span>
  )
}
