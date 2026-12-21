import { useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'

import { StatusBadge } from '@/components/StatusBadge'
import { hasAndroidPickers } from '@/lib/android'
import type { Scan } from '@/lib/api'
import { formatDate } from '@/lib/format'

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
      if (input.current) {
        input.current.value = ''
      }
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
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-5">
        <div>
          <h2 className="card-title">Apps</h2>
          <p className="card-description">
            {apps.length === 0
              ? 'No applications analysed yet.'
              : `${apps.length} application${apps.length === 1 ? '' : 's'} grouped by package name.`}
          </p>
        </div>
        {hasAndroidPickers() ? (
          <a href="#/upload" className="btn btn-primary btn-sm">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add APK
          </a>
        ) : (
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
              type="button"
              onClick={() => input.current?.click()}
              disabled={uploading}
              className="btn btn-primary btn-sm"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {uploading ? 'Uploading...' : 'Add from files'}
            </button>
          </div>
        )}
      </div>

      <div className="p-4 sm:p-5">
        {apps.length === 0 ? (
          <div className="rounded-md border border-dashed border-border bg-secondary/30 px-4 py-8 text-center">
            <p className="text-sm text-muted-foreground">
              No apps yet. Tap &quot;Add from files&quot; to analyse an APK.
            </p>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {apps.map((app) => (
              <li
                key={app.key}
                className="flex flex-col rounded-md border border-border bg-card p-4"
              >
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <StatusBadge status={app.latest.status} />
                  {app.count > 1 ? (
                    <span className="text-xs text-muted-foreground">{app.count} scans</span>
                  ) : null}
                  <span className="ml-auto text-xs text-muted-foreground">
                    {formatDate(app.latest.created_at)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onOpen(app.latest.scan_id)}
                  className="group min-h-11 w-full flex-1 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <p className="break-words text-sm font-medium text-foreground group-hover:text-primary">
                    {app.name}
                  </p>
                  <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
                    {app.packageName ?? app.latest.filename}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    version {app.latest.version_name ?? 'unknown'}
                    {app.latest.version_code !== null ? ` (${app.latest.version_code})` : ''}
                  </p>
                </button>
                <div className="mt-2 border-t border-border pt-2">
                  <button
                    type="button"
                    onClick={() => onDelete(app.latest.scan_id)}
                    className="inline-flex min-h-9 items-center gap-1.5 px-1 text-xs font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {error ? (
          <p role="alert" className="mt-3 break-words text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </section>
  )
}
