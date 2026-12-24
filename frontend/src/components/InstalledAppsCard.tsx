import { useEffect, useRef, useState } from 'react'
import { Search, Smartphone } from 'lucide-react'

import { listInstalledApps, stageInstalledApp, type InstalledApp } from '@/lib/android'
import { ApiError, errorMessage, getScan, uploadApk } from '@/lib/api'

interface ScanEntry {
  stage: string
  scanId?: string
  progress?: number
  error?: string
}

const POLL_MS = 3000

export function InstalledAppsCard({ canScan }: { canScan: boolean }) {
  const [apps, setApps] = useState<InstalledApp[] | null>(null)
  const [listError, setListError] = useState('')
  const [inventoryVersion, refreshInventory] = useState(0)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [jobs, setJobs] = useState<Record<string, ScanEntry>>({})
  const [submitting, setSubmitting] = useState(false)
  const mounted = useRef(false)
  const submittingRef = useRef(false)
  const inventoryRequest = useRef<{ version: number; promise: Promise<InstalledApp[]> } | null>(
    null,
  )

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    if (inventoryRequest.current?.version !== inventoryVersion) {
      inventoryRequest.current = { version: inventoryVersion, promise: listInstalledApps() }
    }
    void inventoryRequest.current.promise
      .then((inventory) => {
        if (cancelled) return
        setApps(inventory)
        setListError('')
        setSelected((chosen) =>
          chosen.filter((name) =>
            inventory.some((app) => app.package === name && !app.unavailableReason),
          ),
        )
      })
      .catch((err) => {
        if (!cancelled) setListError(errorMessage(err, 'Could not load installed apps.'))
      })
    return () => {
      cancelled = true
    }
  }, [inventoryVersion])

  function update(packageName: string, entry: ScanEntry) {
    if (mounted.current) setJobs((current) => ({ ...current, [packageName]: entry }))
  }

  const pending = JSON.stringify(
    Object.entries(jobs)
      .filter(([, job]) => job.scanId && job.stage !== 'Completed' && job.stage !== 'Failed')
      .map(([name, job]) => [name, job.scanId]),
  )

  useEffect(() => {
    const tracked = JSON.parse(pending) as [string, string][]
    if (!tracked.length || !canScan) return
    let cancelled = false
    let timer: number
    const poll = async () => {
      await Promise.all(
        tracked.map(async ([name, scanId]) => {
          try {
            const scan = await getScan(scanId)
            if (!cancelled) {
              setJobs((current) =>
                current[name]?.scanId === scanId
                  ? {
                      ...current,
                      [name]: { scanId, stage: scan.status, error: scan.error ?? undefined },
                    }
                  : current,
              )
            }
          } catch {
            // Preserve the latest server status. The next poll retries the request.
          }
        }),
      )
      if (!cancelled) timer = window.setTimeout(() => void poll(), POLL_MS)
    }
    timer = window.setTimeout(() => void poll(), POLL_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [pending, canScan])

  async function startScan(packageNames: string[]) {
    const available = packageNames.filter(
      (name) => !jobs[name] || ['Completed', 'Failed'].includes(jobs[name].stage),
    )
    if (!canScan || submittingRef.current || !available.length) return
    setSelected((current) => current.filter((name) => !available.includes(name)))
    submittingRef.current = true
    setSubmitting(true)
    for (const name of available) update(name, { stage: 'Waiting to upload' })
    try {
      for (const name of available) {
        if (!mounted.current) break
        update(name, { stage: 'Reading installed APK' })
        try {
          const file = await stageInstalledApp(name)
          if (!mounted.current) break
          update(name, { stage: 'Uploading', progress: 0 })
          const scan = await uploadApk(file, (progress) =>
            update(name, { stage: 'Uploading', progress }),
          )
          update(name, { stage: scan.status, scanId: scan.scan_id, error: scan.error ?? undefined })
        } catch (err) {
          const duplicate = err instanceof ApiError && err.status === 409 ? err.detail : null
          if (
            duplicate &&
            typeof duplicate === 'object' &&
            'scan_id' in duplicate &&
            typeof duplicate.scan_id === 'string'
          ) {
            const stage =
              'status' in duplicate && typeof duplicate.status === 'string'
                ? duplicate.status
                : 'Queued'
            update(name, { stage, scanId: duplicate.scan_id })
          } else {
            update(name, {
              stage: 'Failed',
              error: errorMessage(err, 'Could not submit this APK.'),
            })
          }
        }
      }
    } finally {
      submittingRef.current = false
      if (mounted.current) setSubmitting(false)
    }
  }

  const filter = query.trim().toLowerCase()
  const visible = apps?.filter((app) =>
    [app.label, app.package, app.versionName].some((field) => field.toLowerCase().includes(filter)),
  )

  return (
    <section className="card p-4 sm:p-5" aria-labelledby="installed-apps-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="installed-apps-heading" className="card-title">
            Installed apps
          </h2>
          <p className="card-description">
            Apps visible to Android on this device for authorised static analysis.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={submitting}
          onClick={() => {
            setApps(null)
            setListError('')
            refreshInventory((version) => version + 1)
          }}
        >
          Refresh list
        </button>
      </div>
      <div className="my-4 flex flex-wrap gap-2">
        <label className="relative min-w-44 flex-1">
          <Search aria-hidden="true" className="absolute left-3 top-3 h-4 w-4" />
          <input
            className="input pl-9"
            type="search"
            placeholder="Search installed apps"
            aria-label="Search installed apps"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!canScan || submitting || !selected.length}
          onClick={() => void startScan(selected)}
        >
          Scan selected ({selected.length})
        </button>
      </div>
      {listError ? (
        <p role="alert" className="text-sm">
          {listError}
        </p>
      ) : null}
      {!apps && !listError ? (
        <p role="status" className="text-sm">
          Reading installed apps…
        </p>
      ) : null}
      {visible?.length === 0 ? (
        <p className="text-sm text-muted-foreground">No installed apps match.</p>
      ) : null}
      {visible?.length ? (
        <ul
          className="divide-y divide-border border-y border-border"
          aria-label="Apps on this device"
        >
          {visible.map((app) => {
            const job = jobs[app.package]
            const busy = !!job && job.stage !== 'Completed' && job.stage !== 'Failed'
            return (
              <li key={app.package} className="py-3">
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    aria-label={'Select ' + app.label}
                    className="mt-3 shrink-0"
                    disabled={!!app.unavailableReason || submitting || busy}
                    checked={selected.includes(app.package)}
                    onChange={(event) => {
                      const checked = event.currentTarget.checked
                      setSelected((current) =>
                        checked
                          ? [...current, app.package]
                          : current.filter((name) => name !== app.package),
                      )
                    }}
                  />
                  <div className="relative h-10 w-10 shrink-0 border border-border bg-secondary">
                    <Smartphone aria-hidden="true" className="m-2 h-5 w-5 text-muted-foreground" />
                    <img
                      alt=""
                      loading="lazy"
                      width="40"
                      height="40"
                      className="absolute inset-0 h-full w-full bg-secondary"
                      src={app.icon || undefined}
                      onError={(event) => {
                        event.currentTarget.hidden = true
                      }}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-medium">{app.label}</p>
                    <p className="break-all font-mono text-xs text-muted-foreground">
                      {app.package}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Version {app.versionName || app.versionCode} · Target SDK {app.targetSdk}
                      {app.systemApp ? ' · System app' : ''}
                    </p>
                    {app.access && (
                      <details className="mt-2 text-xs">
                        <summary className="py-2 font-semibold">
                          Permission status ({Object.keys(app.access).length})
                        </summary>
                        <p>Android grant flags at last refresh. Actual use is unknown.</p>
                        {Object.entries(app.access).map(([key, value]) => (
                          <p className="break-all border-t py-2" key={key}>
                            {key} · {value ? 'Granted' : 'No grant reported'}
                          </p>
                        ))}
                      </details>
                    )}
                    {app.unavailableReason ? (
                      <p className="mt-1 text-xs text-muted-foreground">{app.unavailableReason}</p>
                    ) : null}
                  </div>
                  {!app.unavailableReason ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      aria-label={'Scan ' + app.label}
                      disabled={!canScan || submitting || busy}
                      onClick={() => void startScan([app.package])}
                    >
                      Scan
                    </button>
                  ) : null}
                </div>
                {job ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 pl-7" role="status">
                    <span className={busy ? 'text-sm motion-safe:animate-pulse' : 'text-sm'}>
                      {job.stage}
                      {job.progress === undefined ? '' : ' ' + job.progress + '%'}
                    </span>
                    {job.progress !== undefined ? (
                      <progress
                        className="h-2 w-20"
                        max={100}
                        value={job.progress}
                        aria-label={'Uploading ' + app.label}
                      />
                    ) : null}
                    {job.scanId ? (
                      <a
                        className="text-sm underline"
                        href={'#/scans/' + encodeURIComponent(job.scanId)}
                      >
                        View scan
                      </a>
                    ) : null}
                    {job.error ? (
                      <span className="text-sm text-muted-foreground">{job.error}</span>
                    ) : null}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}
    </section>
  )
}
