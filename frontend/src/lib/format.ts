export function formatBytes(value: number): string {
  if (value >= 1024 * 1024) {
    return `${Math.round(value / (1024 * 1024))} MiB`
  }
  if (value >= 1024) {
    return `${Math.round(value / 1024)} KiB`
  }
  return `${value} B`
}
