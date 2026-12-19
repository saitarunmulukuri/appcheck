import { statusState } from '@/lib/api'

const styles: Record<string, string> = {
  queued: 'border-slate-500 bg-slate-900 text-slate-200',
  scanning: 'border-sky-600 bg-sky-950 text-sky-200',
  completed: 'border-emerald-600 bg-emerald-950 text-emerald-200',
  failed: 'border-red-700 bg-red-950 text-red-200',
}

const labels: Record<string, string> = {
  queued: 'Queued',
  scanning: 'Scanning',
  completed: 'Completed',
  failed: 'Failed',
}

export function StatusBadge({ status }: { status: string }) {
  const state = statusState(status)
  return (
    <span
      className={`inline-flex min-h-8 items-center rounded-md border px-3 text-sm font-medium ${styles[state]}`}
    >
      {labels[state]}
    </span>
  )
}
