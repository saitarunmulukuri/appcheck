import { useRef, useState } from 'react'
import type { ChangeEvent } from 'react'

import { StatusBadge } from '@/components/StatusBadge'
import type { Scan } from '@/lib/api'

interface AppEntry {
  key: string
  name: string
  packageName: string | null
  latest: Scan
  count: number
}

function groupApps(scans: Scan[]): AppEntry[] {
  const entries = new Map<string, AppEntry>()
  for (const scan of scans) {
    const key = scan.package_name ?? scan.application_name ?? scan.filename
    const existing = entries.get(key)
    if (!existing) {
      entries.set(key, {
        key,
        name: scan.application_name ?? scan.filename,
        packageName: scan.package_name,
        latest: scan,
        count: 1,
      })
      continue
    }
    existing.count += 1
    if (new Date(scan.created_at).getTime() > new Date(existing.latest.created_at).getTime()) {
      existing.latest = scan
    }
  }
  return [...entries.values()].sort(
    (a, b) => new Date(b.latest.created_at).getTime() - new Date(a.latest.created_at).getTime(),
  )
}

interface AppsListProps {
  scans: Scan[]
  uploading: boolean
  onOpen: (scanId: string) => void
  onUpload: (file: File) => Promise<boolean>
  onDelete: (scanId: string) => void
}

export function AppsList({ scans, uploading, onOpen, onUpload, onDelete }: AppsListProps) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const apps = groupApps(scans)

  const onChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) {
      return
    }
    setError('')
    if (!file.name.toLowerCase().endsWith('.apk')) {
      setError('Only single .apk files are supported.')
      return
    }
    const success = await onUpload(file)
    if (!success) {
      setError('Upload failed. Check the file and try again.')
    }
    if (input.current) {
      input.current.value = ''
    }
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Apps</h2>
        <div>
          <input
            ref={input}
            type="file"
            accept=".apk"
            aria-label="Add APK from files"
            onChange={(event) => void onChange(event)}
            className="sr-only"
          />
          <button
            onClick={() => input.current?.click()}
            disabled={uploading}
            className="min-h-11 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            {uploading ? 'Uploading...' : 'Add from files'}
          </button>
        </div>
      </div>

      {apps.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No apps yet. Tap &quot;Add from files&quot; to analyse an APK.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {apps.map((app) => (
            <li key={app.key} className="rounded-xl border border-border p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <StatusBadge status={app.latest.status} />
                {app.count > 1 ? (
                  <span className="text-xs text-muted-foreground">{app.count} scans</span>
                ) : null}
              </div>
              <button
                onClick={() => onOpen(app.latest.scan_id)}
                className="min-h-11 w-full text-left"
              >
                <p className="break-words font-medium">{app.name}</p>
                <p className="break-all text-xs text-muted-foreground">
                  {app.packageName ?? app.latest.filename}
                </p>
                <p className="text-xs text-muted-foreground">
                  version {app.latest.version_name ?? 'unknown'}
                  {app.latest.version_code !== null ? ` (${app.latest.version_code})` : ''}
                </p>
              </button>
              <button
                onClick={() => onDelete(app.latest.scan_id)}
                className="mt-2 min-h-11 rounded-md border border-red-300 px-4 text-xs font-medium text-red-700"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      {error ? <p className="mt-3 break-words text-sm text-destructive">{error}</p> : null}
    </section>
  )
}
