import { statusState } from '@/lib/api'

const styles: Record<string, string> = {
  queued: 'border-slate-300 bg-slate-100 text-slate-700',
  scanning: 'border-sky-300 bg-sky-100 text-sky-700',
  completed: 'border-green-300 bg-green-100 text-green-700',
  failed: 'border-red-300 bg-red-100 text-red-700',
}

const labels: Record<string, string> = {
  queued: 'Queued',
  scanning: 'In progress',
  completed: 'Completed',
  failed: 'Failed',
}

export function StatusBadge({ status }: { status: string }) {
  const state = statusState(status)
  return (
    <span
      className={`inline-flex min-h-7 items-center rounded-full border px-3 text-xs font-medium ${styles[state]}`}
    >
      {labels[state]}
    </span>
  )
}
