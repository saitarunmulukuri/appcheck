import { useCallback, useEffect, useRef, useState } from 'react'
import { ShieldCheck } from 'lucide-react'

import { type Finding, type Scan, getFindings, getScan, listScans, uploadApk } from '@/lib/api'

const TERMINAL_STATUSES = new Set(['Completed', 'Failed'])
const SEVERITIES = ['Critical', 'High', 'Medium', 'Low', 'Info'] as const

const severityClass: Record<string, string> = {
  Critical: 'bg-red-950 text-red-300 border-red-800',
  High: 'bg-orange-950 text-orange-300 border-orange-800',
  Medium: 'bg-amber-950 text-amber-300 border-amber-800',
  Low: 'bg-sky-950 text-sky-300 border-sky-800',
  Info: 'bg-slate-900 text-slate-300 border-slate-700',
}

export default function App() {
  const [scans, setScans] = useState<Scan[]>([])
  const [selected, setSelected] = useState<Scan | null>(null)
  const [findings, setFindings] = useState<Finding[]>([])
  const [severityCounts, setSeverityCounts] = useState<Record<string, number>>({})
  const [severityFilter, setSeverityFilter] = useState('')
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const refreshScans = useCallback(async () => {
    try {
      const page = await listScans()
      setScans(page.items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load scans')
    }
  }, [])

  const refreshFindings = useCallback(async (scanId: string, severity: string) => {
    try {
      const page = await getFindings(scanId, severity || undefined)
      setFindings(page.items)
      setSeverityCounts(page.severity_counts)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load findings')
    }
  }, [])

  useEffect(() => {
    void refreshScans()
  }, [refreshScans])

  useEffect(() => {
    if (!selected) {
      return
    }
    let cancelled = false
    const tick = async () => {
      try {
        const latest = await getScan(selected.scan_id)
        if (cancelled) {
          return
        }
        setSelected(latest)
        if (TERMINAL_STATUSES.has(latest.status)) {
          void refreshFindings(latest.scan_id, severityFilter)
          void refreshScans()
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not refresh the scan')
        }
      }
    }
    void tick()
    const timer = window.setInterval(() => {
      if (!TERMINAL_STATUSES.has(selected.status)) {
        void tick()
      }
    }, 3000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [selected, severityFilter, refreshFindings, refreshScans])

  const onUpload = async (event: React.FormEvent) => {
    event.preventDefault()
    const file = fileInput.current?.files?.[0]
    if (!file) {
      setError('Choose an APK first')
      return
    }
    setUploading(true)
    setError('')
    try {
      const scan = await uploadApk(file)
      setSelected(scan)
      setFindings([])
      setSeverityFilter('')
      await refreshScans()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  const onSelect = async (scan: Scan) => {
    setSelected(scan)
    setSeverityFilter('')
    await refreshFindings(scan.scan_id, '')
  }

  const onSeverity = async (severity: string) => {
    setSeverityFilter(severity)
    if (selected) {
      await refreshFindings(selected.scan_id, severity)
    }
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-6xl space-y-8 px-6 py-10">
        <header className="flex items-center gap-3">
          <ShieldCheck className="h-8 w-8 text-primary" aria-hidden="true" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">PayShield</h1>
            <p className="text-sm text-muted-foreground">
              APK security analysis - live results from the real API
            </p>
          </div>
        </header>

        <section className="rounded-2xl border border-border bg-card p-6">
          <h2 className="mb-4 text-lg font-medium">Upload an APK</h2>
          <form onSubmit={onUpload} className="flex flex-wrap items-center gap-3">
            <input
              ref={fileInput}
              type="file"
              accept=".apk"
              className="text-sm text-muted-foreground file:mr-3 file:rounded-md file:border file:border-border file:bg-secondary file:px-3 file:py-1.5 file:text-sm file:text-secondary-foreground"
            />
            <button
              type="submit"
              disabled={uploading}
              className="rounded-md bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {uploading ? 'Uploading...' : 'Upload and scan'}
            </button>
          </form>
          {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}
        </section>

        {selected ? (
          <section className="rounded-2xl border border-border bg-card p-6">
            <h2 className="mb-2 text-lg font-medium">Selected scan</h2>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Scan ID</dt>
                <dd className="font-mono">{selected.scan_id}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Status</dt>
                <dd className="font-medium">{selected.status}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">File</dt>
                <dd>{selected.filename}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">SHA-256</dt>
                <dd className="break-all font-mono text-xs">{selected.sha256}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">App</dt>
                <dd>{selected.application_name ?? '-'}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Created</dt>
                <dd>{selected.created_at}</dd>
              </div>
            </dl>
          </section>
        ) : null}

        <section className="rounded-2xl border border-border bg-card p-6">
          <h2 className="mb-4 text-lg font-medium">Scans</h2>
          {scans.length === 0 ? (
            <p className="text-sm text-muted-foreground">No scans yet.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-2">File</th>
                  <th className="py-2">Status</th>
                  <th className="py-2">App</th>
                  <th className="py-2">Created</th>
                  <th className="py-2"></th>
                </tr>
              </thead>
              <tbody>
                {scans.map((scan) => (
                  <tr key={scan.scan_id} className="border-t border-border">
                    <td className="py-2">{scan.filename}</td>
                    <td className="py-2">{scan.status}</td>
                    <td className="py-2">{scan.application_name ?? '-'}</td>
                    <td className="py-2 text-muted-foreground">{scan.created_at}</td>
                    <td className="py-2 text-right">
                      <button
                        onClick={() => void onSelect(scan)}
                        className="rounded-md border border-border px-3 py-1 text-xs hover:bg-secondary"
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {selected ? (
          <section className="rounded-2xl border border-border bg-card p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-medium">Findings</h2>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => void onSeverity('')}
                  className={`rounded-md border px-3 py-1 text-xs ${
                    severityFilter === ''
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border'
                  }`}
                >
                  All
                </button>
                {SEVERITIES.map((severity) => (
                  <button
                    key={severity}
                    onClick={() => void onSeverity(severity)}
                    className={`rounded-md border px-3 py-1 text-xs ${
                      severityFilter === severity
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border'
                    }`}
                  >
                    {severity} ({severityCounts[severity] ?? 0})
                  </button>
                ))}
              </div>
            </div>
            {findings.length === 0 ? (
              <p className="text-sm text-muted-foreground">No findings to show.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="py-2">Severity</th>
                    <th className="py-2">Title</th>
                    <th className="py-2">Category</th>
                    <th className="py-2">Confidence</th>
                  </tr>
                </thead>
                <tbody>
                  {findings.map((finding) => (
                    <tr key={finding.id} className="border-t border-border align-top">
                      <td className="py-2">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-xs ${
                            severityClass[finding.severity] ?? ''
                          }`}
                        >
                          {finding.severity}
                        </span>
                      </td>
                      <td className="py-2">
                        <p>{finding.title}</p>
                        {finding.file_path ? (
                          <p className="font-mono text-xs text-muted-foreground">
                            {finding.file_path}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-2">{finding.category}</td>
                      <td className="py-2">{finding.confidence}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        ) : null}
      </div>
    </main>
  )
}
