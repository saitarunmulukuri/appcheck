import { statusState } from '@/lib/api'

const styles: Record<string, string> = {
  queued: 'border-border bg-transparent text-muted-foreground',
  scanning: 'border-foreground/40 bg-transparent text-foreground',
  completed: 'border-border bg-secondary text-foreground',
  partial: 'border-amber-500/50 bg-amber-500/10 text-foreground',
  failed: 'border-foreground bg-foreground text-background',
}

const labels: Record<string, string> = {
  queued: 'Queued',
  scanning: 'In progress',
  completed: 'Completed',
  partial: 'Partial',
  failed: 'Failed',
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const state = statusState(status)
  return <span className={`badge ${styles[state]}`}>{label ?? labels[state]}</span>
}
