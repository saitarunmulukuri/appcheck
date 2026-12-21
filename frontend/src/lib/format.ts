export function formatBytes(value: number): string {
  if (value >= 1024 * 1024) {
    return `${Math.round(value / (1024 * 1024))} MiB`
  }
  if (value >= 1024) {
    return `${Math.round(value / 1024)} KiB`
  }
  return `${value} B`
}

function toDate(value: string): Date | null {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatDateTime(value: string): string {
  const date = toDate(value)
  if (!date) {
    return value
  }
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatDate(value: string): string {
  const date = toDate(value)
  if (!date) {
    return value
  }
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function formatTime(value: string): string {
  const date = toDate(value)
  if (!date) {
    return ''
  }
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

export function shortHash(value: string, length = 12): string {
  if (value.length <= length * 2) {
    return value
  }
  return `${value.slice(0, length)}…${value.slice(-4)}`
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return count === 1 ? singular : (plural ?? `${singular}s`)
}
