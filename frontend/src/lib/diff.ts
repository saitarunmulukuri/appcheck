import type { Finding } from './api'

export type DiffStatus = 'New' | 'Changed' | 'Unchanged'

/**
 * Compare a scan's findings with the previous scan of the same app.
 * A finding is keyed by title + file path; `Changed` means the severity differs.
 * Returns an empty record when there is no previous scan to compare with.
 */
export function diffFindings(
  current: Finding[],
  previous: Finding[] | null,
): Record<number, DiffStatus> {
  if (previous === null) {
    return {}
  }
  const before = new Map<string, string>()
  for (const finding of previous) {
    before.set(`${finding.title}|${finding.file_path ?? ''}`, finding.severity)
  }
  const result: Record<number, DiffStatus> = {}
  for (const finding of current) {
    const key = `${finding.title}|${finding.file_path ?? ''}`
    const previousSeverity = before.get(key)
    if (previousSeverity === undefined) {
      result[finding.id] = 'New'
    } else if (previousSeverity !== finding.severity) {
      result[finding.id] = 'Changed'
    } else {
      result[finding.id] = 'Unchanged'
    }
  }
  return result
}
