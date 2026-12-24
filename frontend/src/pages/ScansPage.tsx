import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, History, Plus, Trash2 } from 'lucide-react'

import { PageHeader } from '@/components/PageHeader'
import { SEVERITIES } from '@/components/SeverityChip'
import { StatusBadge } from '@/components/StatusBadge'
import { EmptyState, ErrorNotice, LoadingState } from '@/components/States'
import { type Scan, deleteScan, errorMessage, listScans } from '@/lib/api'
import { formatBytes, formatDateTime, pluralize } from '@/lib/format'
import { navigate, useRoute } from '@/lib/router'

const PAGE_SIZE = 8

const STATUS_OPTIONS = [
  'Queued',
  'Validating',
  'Scanning',
  'Processing findings',
  'Completed',
  'Partial',
  'Failed',
] as const

function findingSummary(scan: Scan): string {
  if (scan.status === 'Completed' || scan.status === 'Partial') {
    const counts = scan.severity_counts ?? {}
    const parts = SEVERITIES.filter((level) => (counts[level] ?? 0) > 0).map(
      (level) => `${counts[level]} ${level}`,
    )
    const base = parts.length > 0 ? parts.join(' · ') : 'No findings recorded'
    return scan.status === 'Partial' ? `${base} (Partial)` : base
  }
  if (scan.status === 'Failed') {
    return 'Scan failed'
  }
  return 'In progress'
}

export function ScansPage() {
  const route = useRoute()
  const rawStatus = route.query.get('status') ?? ''
  const statusFilter = (STATUS_OPTIONS as readonly string[]).includes(rawStatus) ? rawStatus : ''
  const sort: '-created_at' | 'created_at' =
    route.query.get('sort') === 'created_at' ? 'created_at' : '-created_at'
  const parsedPage = Number(route.query.get('page'))
  const page = Number.isSafeInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1

  const [scans, setScans] = useState<Scan[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const [statusMessage, setStatusMessage] = useState('')

  // Filters live in the URL, so a filtered view can be shared or reloaded.
  const updateQuery = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(route.query)
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === '') {
        next.delete(key)
      } else {
        next.set(key, value)
      }
    }
    const query = next.toString()
    navigate(`/scans${query ? `?${query}` : ''}`, { replace: true })
  }

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    listScans({
      page,
      pageSize: PAGE_SIZE,
      status: statusFilter || undefined,
      sort,
    })
      .then((data) => {
        if (!cancelled) {
          setScans(data.items)
          setTotal(data.total)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(errorMessage(err, 'Could not load scans.'))
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [page, statusFilter, sort, reloadKey])

  const onDelete = async (scan: Scan) => {
    if (!window.confirm('Remove this scan, its APK and its report?')) {
      return
    }
    setActionError('')
    setStatusMessage('')
    setDeletingId(scan.scan_id)
    try {
      await deleteScan(scan.scan_id)
      setStatusMessage(`Removed "${scan.filename}" and its stored files.`)
      if (scans.length === 1 && page > 1) {
        updateQuery({ page: page - 1 > 1 ? String(page - 1) : null })
      } else {
        setReloadKey((key) => key + 1)
      }
    } catch (err) {
      setActionError(errorMessage(err, 'Could not remove the scan.'))
    } finally {
      setDeletingId(null)
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1
  const to = Math.min(total, page * PAGE_SIZE)
  const hasFilters = statusFilter !== '' || sort !== '-created_at'

  return (
    <div>
      <PageHeader
        title="Scan history"
        description="Every uploaded APK, its status and a link to its findings and report."
        actions={
          <a href="#/upload" className="btn btn-primary btn-sm">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Analyse APK
          </a>
        }
      />

      <div className="mb-4 flex flex-col gap-3 rounded-md border border-border bg-card p-3 sm:flex-row sm:items-end sm:p-4">
        <label className="sm:w-56">
          <span className="label">Status</span>
          <select
            value={statusFilter}
            onChange={(event) => {
              updateQuery({ status: event.target.value || null, page: null })
              setStatusMessage('')
            }}
            aria-label="Filter by status"
            className="input"
          >
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </label>
        <label className="sm:w-44">
          <span className="label">Sort</span>
          <select
            value={sort}
            onChange={(event) => {
              updateQuery({
                sort: event.target.value === '-created_at' ? null : event.target.value,
                page: null,
              })
            }}
            aria-label="Sort scans"
            className="input"
          >
            <option value="-created_at">Newest first</option>
            <option value="created_at">Oldest first</option>
          </select>
        </label>
        <p className="text-xs text-muted-foreground sm:ml-auto sm:pb-2.5">
          {total} {pluralize(total, 'scan')}
        </p>
      </div>

      {statusMessage ? (
        <p
          role="status"
          className="mb-4 rounded-md border border-foreground/40 bg-secondary px-4 py-3 font-mono text-xs text-foreground"
        >
          {statusMessage}
        </p>
      ) : null}
      {actionError ? (
        <div className="mb-4">
          <ErrorNotice message={actionError} />
        </div>
      ) : null}

      {loading && scans.length === 0 && !error ? <LoadingState label="Loading scans..." /> : null}

      {error && scans.length === 0 ? (
        <ErrorNotice message={error} onRetry={() => setReloadKey((key) => key + 1)} />
      ) : null}

      {!loading && !error && scans.length === 0 ? (
        total > 0 ? (
          <EmptyState
            icon={<History className="h-5 w-5" aria-hidden="true" />}
            title="No scans on this page"
            description="The requested page is past the end of the list."
            action={
              <button
                type="button"
                onClick={() => updateQuery({ page: null })}
                className="btn btn-secondary btn-sm"
              >
                Back to page 1
              </button>
            }
          />
        ) : statusFilter ? (
          <EmptyState
            icon={<History className="h-5 w-5" aria-hidden="true" />}
            title="No scans match this filter"
            description="Try another status, or clear the filter to see every scan."
            action={
              <button
                type="button"
                onClick={() => updateQuery({ status: null, page: null })}
                className="btn btn-secondary btn-sm"
              >
                Clear filter
              </button>
            }
          />
        ) : (
          <EmptyState
            icon={<History className="h-5 w-5" aria-hidden="true" />}
            title="No scans yet"
            description="Upload an authorised APK to start your first static analysis."
            action={
              <a href="#/upload" className="btn btn-primary btn-sm">
                <Plus className="h-4 w-4" aria-hidden="true" />
                Upload an APK
              </a>
            }
          />
        )
      ) : null}

      {scans.length > 0 ? (
        <>
          {error ? (
            <div className="mb-4">
              <ErrorNotice message={error} onRetry={() => setReloadKey((key) => key + 1)} />
            </div>
          ) : null}
          <section className="card overflow-hidden" aria-busy={loading}>
            <div className="hidden border-b border-border bg-secondary/40 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(0,0.9fr)_minmax(0,1.5fr)_minmax(0,1.1fr)_auto] md:items-center md:gap-4">
              <span>Application</span>
              <span>Status</span>
              <span>Findings</span>
              <span>Uploaded</span>
              <span className="text-right">Actions</span>
            </div>
            <ul className={`divider-list ${loading ? 'opacity-60' : ''}`}>
              {scans.map((scan) => (
                <li
                  key={scan.scan_id}
                  className="grid gap-3 px-4 py-4 transition-colors hover:bg-accent/30 md:grid-cols-[minmax(0,2.2fr)_minmax(0,0.9fr)_minmax(0,1.5fr)_minmax(0,1.1fr)_auto] md:items-center md:gap-4 md:px-5"
                >
                  <div className="min-w-0">
                    <a
                      href={`#/scans/${scan.scan_id}`}
                      className="block truncate rounded-sm text-sm font-medium text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    >
                      {scan.application_name ?? scan.filename}
                    </a>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {scan.filename} · {formatBytes(scan.size_bytes)}
                    </p>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                      {scan.package_name ?? 'Package not identified'}
                    </p>
                  </div>
                  <div>
                    <StatusBadge status={scan.status} />
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {findingSummary(scan)}
                  </p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(scan.created_at)}</p>
                  <div className="flex flex-wrap items-center gap-1.5 md:justify-end">
                    <a href={`#/scans/${scan.scan_id}`} className="btn btn-secondary btn-sm">
                      Open
                    </a>
                    {scan.status === 'Completed' || scan.status === 'Partial' ? (
                      <a href={`#/scans/${scan.scan_id}/report`} className="btn btn-ghost btn-sm">
                        Report
                      </a>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void onDelete(scan)}
                      disabled={deletingId === scan.scan_id}
                      aria-label={`Delete scan ${scan.filename}`}
                      title="Delete scan"
                      className="btn btn-danger btn-sm px-2.5"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            {totalPages > 1 || hasFilters ? (
              <div className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <p className="text-xs text-muted-foreground">
                  Showing {from}–{to} of {total}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateQuery({ page: page - 1 > 1 ? String(page - 1) : null })}
                    disabled={page <= 1 || loading}
                    aria-label="Previous page"
                    className="btn btn-secondary btn-sm"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    Previous
                  </button>
                  <span className="px-1 text-xs text-muted-foreground">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateQuery({ page: String(page + 1) })}
                    disabled={page >= totalPages || loading}
                    aria-label="Next page"
                    className="btn btn-secondary btn-sm"
                  >
                    Next
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        </>
      ) : null}
    </div>
  )
}
