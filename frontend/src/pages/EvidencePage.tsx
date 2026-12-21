import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ChangeEvent } from 'react'
import { ChevronLeft, ChevronRight, FileSpreadsheet, Link2, Loader2, Trash2, X } from 'lucide-react'

import { PageHeader } from '@/components/PageHeader'
import { CopyButton } from '@/components/CopyButton'
import { StatusBadge } from '@/components/StatusBadge'
import { EmptyState, ErrorBanner, ErrorNotice, LoadingState } from '@/components/States'
import { TransactionDetailPage } from '@/pages/TransactionDetailPage'
import {
  ApiError,
  type CustodyEvent,
  type Evidence,
  type FraudFlag,
  type Transaction,
  correlateEvidence,
  deleteEvidence,
  errorMessage,
  formatAmount,
  getCustody,
  getFlags,
  getTransactions,
  importStatement,
  listEvidence,
} from '@/lib/api'
import { useDebouncedValue } from '@/lib/hooks'
import { formatBytes, formatDateTime, pluralize } from '@/lib/format'

const ACTIVE_STATUSES = new Set(['Queued', 'Parsing'])
const POLL_MS = 3000
const PAGE_SIZE = 20

function rupeesToMinor(value: string): number | undefined {
  if (!value.trim()) {
    return undefined
  }
  const rupees = Number(value)
  if (!Number.isFinite(rupees) || rupees < 0) {
    return undefined
  }
  return Math.round(rupees * 100)
}

interface EvidencePageProps {
  /** Controlled selection from the route (#/evidence/:id). Omit for internal state. */
  evidenceId?: string
  onSelectEvidence?: (evidenceId: string | null) => void
  onOpenTransaction?: (transactionId: number) => void
}

export function EvidencePage({
  evidenceId,
  onSelectEvidence,
  onOpenTransaction,
}: EvidencePageProps = {}) {
  const controlled = onSelectEvidence !== undefined
  const [imports, setImports] = useState<Evidence[]>([])
  const [importsLoaded, setImportsLoaded] = useState(false)
  const [listError, setListError] = useState('')
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null)
  const selectedId = controlled ? (evidenceId ?? null) : internalSelectedId

  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [custody, setCustody] = useState<CustodyEvent[]>([])
  const [flags, setFlags] = useState<FraudFlag[]>([])
  const [direction, setDirection] = useState('')
  const [counterparty, setCounterparty] = useState('')
  const [minRupees, setMinRupees] = useState('')
  const debouncedCounterparty = useDebouncedValue(counterparty.trim(), 350)
  const debouncedMinRupees = useDebouncedValue(minRupees.trim(), 350)

  const [txLoading, setTxLoading] = useState(true)
  const [detailError, setDetailError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [uploading, setUploading] = useState(false)
  const [correlating, setCorrelating] = useState(false)
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const [detailId, setDetailId] = useState<number | null>(null)

  const refreshImports = useCallback(async () => {
    try {
      const first = await listEvidence({ page: 1, pageSize: 100 })
      const items = [...first.items]
      let nextPage = 2
      while (items.length < first.total) {
        const next = await listEvidence({ page: nextPage, pageSize: 100 })
        if (next.items.length === 0) {
          break
        }
        items.push(...next.items)
        nextPage += 1
      }
      setImports(items)
      setImportsLoaded(true)
      setListError('')
    } catch (err) {
      setImportsLoaded(true)
      setListError(errorMessage(err, 'Could not load imports.'))
    }
  }, [])

  useEffect(() => {
    void refreshImports()
  }, [refreshImports])

  const selected = useMemo(
    () => (selectedId ? (imports.find((item) => item.id === selectedId) ?? null) : null),
    [imports, selectedId],
  )
  const activeId = selected?.id ?? null
  const activeStatus = selected?.status ?? null

  const resetFilters = useCallback(() => {
    setDirection('')
    setCounterparty('')
    setMinRupees('')
    setPage(1)
  }, [])

  const applySelect = useCallback(
    (id: string | null) => {
      resetFilters()
      setNotice('')
      setActionError('')
      if (id) {
        setTxLoading(true)
      }
      if (controlled) {
        onSelectEvidence(id)
      } else {
        setInternalSelectedId(id)
      }
    },
    [controlled, onSelectEvidence, resetFilters],
  )

  // Load transactions, custody and flags for the selected import.
  useEffect(() => {
    if (!activeId) {
      setTransactions([])
      setTotal(0)
      setCustody([])
      setFlags([])
      setDetailError('')
      setTxLoading(false)
      return
    }
    let cancelled = false
    setTxLoading(true)
    setDetailError('')
    Promise.all([
      getTransactions(activeId, {
        direction: direction || undefined,
        counterparty: debouncedCounterparty || undefined,
        minAmountMinor: rupeesToMinor(debouncedMinRupees),
        page,
        pageSize: PAGE_SIZE,
      }),
      getCustody(activeId),
      getFlags(activeId).catch(() => [] as FraudFlag[]),
    ])
      .then(([txPage, events, flagRows]) => {
        if (cancelled) {
          return
        }
        setTransactions(txPage.items)
        setTotal(txPage.total)
        setCustody(Array.isArray(events) ? events : [])
        setFlags(Array.isArray(flagRows) ? flagRows : [])
        if (page > 1 && txPage.items.length === 0 && txPage.total > 0) {
          setPage(Math.max(1, Math.ceil(txPage.total / PAGE_SIZE)))
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setDetailError(errorMessage(err, 'Could not load the import.'))
        }
      })
      .finally(() => {
        if (!cancelled) {
          setTxLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [
    activeId,
    activeStatus,
    direction,
    debouncedCounterparty,
    debouncedMinRupees,
    page,
    refreshKey,
  ])

  // Poll while the selected import is still queued or parsing.
  useEffect(() => {
    if (!activeStatus || !ACTIVE_STATUSES.has(activeStatus)) {
      return
    }
    const timer = window.setInterval(() => {
      void refreshImports()
      setRefreshKey((key) => key + 1)
    }, POLL_MS)
    return () => window.clearInterval(timer)
  }, [activeStatus, refreshImports])

  const onUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) {
      return
    }
    setActionError('')
    setNotice('')
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setActionError('Only CSV statements are supported.')
      input.value = ''
      return
    }
    if (file.size === 0) {
      setActionError('This file is empty. Choose a non-empty CSV statement.')
      input.value = ''
      return
    }
    setUploading(true)
    try {
      const evidence = await importStatement(file)
      await refreshImports()
      applySelect(evidence.id)
      if (evidence.status === 'Completed') {
        setNotice(
          `Imported "${evidence.original_filename}". Parsed ${evidence.row_count ?? 0} ${pluralize(
            evidence.row_count ?? 0,
            'row',
          )}.`,
        )
      } else if (evidence.status === 'Failed') {
        setNotice(`Imported "${evidence.original_filename}", but parsing failed.`)
      } else {
        setNotice(`Imported "${evidence.original_filename}". Parsing is in progress.`)
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const detail =
          err.detail && typeof err.detail === 'object'
            ? (err.detail as { evidence_id?: unknown })
            : null
        const existingId =
          detail && typeof detail.evidence_id === 'string' ? detail.evidence_id : null
        await refreshImports()
        if (existingId) {
          applySelect(existingId)
          const existing = imports.find((item) => item.id === existingId)
          setNotice(
            `This statement was already imported${
              existing ? ` as "${existing.original_filename}"` : ''
            }. Opening the existing import.`,
          )
        } else {
          setActionError(err.message)
        }
      } else {
        setActionError(errorMessage(err, 'Import failed.'))
      }
    } finally {
      setUploading(false)
      input.value = ''
    }
  }

  const onRemove = async (item: Evidence) => {
    if (!window.confirm('Remove this import and its transactions? The custody log is kept.')) {
      return
    }
    setActionError('')
    setNotice('')
    try {
      await deleteEvidence(item.id)
      const removedSelected = selectedId === item.id
      if (removedSelected) {
        setFlags([])
        setTransactions([])
        setCustody([])
        setTotal(0)
        applySelect(null)
      }
      await refreshImports()
      setNotice(`Removed "${item.original_filename}". The custody log is kept.`)
    } catch (err) {
      setActionError(errorMessage(err, 'Could not remove the import.'))
    }
  }

  const onCorrelate = async () => {
    if (!selected) {
      return
    }
    setActionError('')
    setNotice('')
    setCorrelating(true)
    try {
      const result = await correlateEvidence(selected.id)
      setNotice(
        result.links_created > 0
          ? `Correlation complete: ${result.links_created} new ${pluralize(
              result.links_created,
              'link',
            )} created. Indicators were refreshed.`
          : 'Correlation complete: no new links were found. Indicators were refreshed.',
      )
      setRefreshKey((key) => key + 1)
    } catch (err) {
      setActionError(errorMessage(err, 'Could not correlate this import.'))
    } finally {
      setCorrelating(false)
    }
  }

  const openTransaction = (transactionId: number) => {
    if (onOpenTransaction) {
      onOpenTransaction(transactionId)
    } else {
      setDetailId(transactionId)
    }
  }

  if (detailId !== null) {
    return <TransactionDetailPage transactionId={detailId} onBack={() => setDetailId(null)} />
  }

  const filtersActive = direction !== '' || counterparty.trim() !== '' || minRupees.trim() !== ''
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const showingFrom = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1
  const showingTo = Math.min(total, page * PAGE_SIZE)
  const selectedActive = activeStatus !== null && ACTIVE_STATUSES.has(activeStatus)
  const selectedCompleted = activeStatus === 'Completed'

  return (
    <div>
      <PageHeader
        title="Transaction evidence"
        description="Import CSV statements, review parsed transactions and triage fraud indicators. Indicators are for review only — they are never confirmed fraud."
      />

      {actionError ? (
        <div className="mb-4">
          <ErrorBanner message={actionError} onDismiss={() => setActionError('')} />
        </div>
      ) : null}
      {notice ? (
        <div
          role="status"
          className="mb-4 flex items-start justify-between gap-3 rounded-md border border-foreground/40 bg-secondary px-4 py-3 text-sm text-foreground"
        >
          <span className="min-w-0 break-words leading-relaxed">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice('')}
            aria-label="Dismiss notice"
            className="-m-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-accent"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <section className="card mb-6 p-4 sm:p-5">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,280px)] lg:items-end lg:gap-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="card-title">Import a statement</h2>
            </div>
            <p className="card-description">
              Import a CSV statement exported from a payment app or bank. The file is hashed
              (SHA-256) and recorded in the custody log before parsing.
            </p>
            <label className="mt-3 block">
              <span className="label">Statement file (.csv)</span>
              <input
                type="file"
                accept=".csv"
                aria-label="Statement file"
                onChange={(event) => void onUpload(event)}
                disabled={uploading}
                className="block w-full cursor-pointer rounded-md border border-input bg-card text-sm text-muted-foreground file:mr-3 file:min-h-10 file:cursor-pointer file:border-0 file:border-r file:border-border file:bg-secondary file:px-4 file:text-sm file:font-medium file:text-foreground hover:file:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
              />
            </label>
          </div>
          <div className="text-xs leading-relaxed text-muted-foreground lg:pb-1.5">
            <p>
              Use only statements you are authorised to analyse. Prefer synthetic data when testing.
            </p>
            {uploading ? (
              <p
                className="mt-2 inline-flex items-center gap-1.5 text-sm text-foreground"
                role="status"
              >
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Importing...
              </p>
            ) : null}
          </div>
        </div>
      </section>

      {listError ? (
        <div className="mb-4">
          <ErrorNotice message={listError} onRetry={() => void refreshImports()} />
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)] lg:items-start">
        <section className="card overflow-hidden">
          <div className="border-b border-border px-4 py-4 sm:px-5">
            <h2 className="card-title">Imported statements</h2>
            <p className="card-description">
              {imports.length === 0
                ? 'No statements in this workspace yet.'
                : `${imports.length} ${pluralize(imports.length, 'statement')} stored with its hash and custody trail.`}
            </p>
          </div>
          {!importsLoaded ? (
            <p
              className="flex items-center gap-2 px-4 py-5 text-sm text-muted-foreground sm:px-5"
              role="status"
            >
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Loading imports...
            </p>
          ) : imports.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground sm:px-5">
              No statements imported yet. Choose a CSV file above to begin.
            </p>
          ) : (
            <ul className="divider-list">
              {imports.map((item) => {
                const isSelected = selected?.id === item.id
                return (
                  <li
                    key={item.id}
                    className={`px-4 py-4 transition-colors sm:px-5 ${
                      isSelected ? 'bg-primary/[0.035]' : 'hover:bg-accent/30'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 break-words text-sm font-medium text-foreground">
                        {item.original_filename}
                      </p>
                      <StatusBadge
                        status={item.status}
                        label={item.status === 'Parsing' ? 'Parsing' : undefined}
                      />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {item.row_count ?? 0} {pluralize(item.row_count ?? 0, 'row')} ·{' '}
                      {formatBytes(item.size_bytes)} · {formatDateTime(item.created_at)}
                    </p>
                    <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
                      sha256 {item.sha256.slice(0, 24)}...
                    </p>
                    {item.status === 'Failed' ? (
                      <p className="mt-1.5 break-words text-xs leading-relaxed text-foreground">
                        {item.error ?? 'Parsing failed.'}
                      </p>
                    ) : null}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => applySelect(item.id)}
                        className={`btn btn-sm ${isSelected ? 'btn-primary' : 'btn-secondary'}`}
                      >
                        Open transactions
                      </button>
                      {item.status === 'Completed' ? (
                        <a href={`#/evidence/${item.id}/report`} className="btn btn-ghost btn-sm">
                          Report
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => void onRemove(item)}
                        className="btn btn-danger btn-sm ml-auto"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Remove
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <div className="min-w-0">
          {!selectedId ? (
            <EmptyState
              icon={<FileSpreadsheet className="h-5 w-5" aria-hidden="true" />}
              title="Select an import"
              description="Open an imported statement to review its transactions, fraud indicators and chain of custody."
            />
          ) : !importsLoaded ? (
            <LoadingState label="Loading import..." />
          ) : !selected ? (
            <EmptyState
              title="Import not found"
              description="This statement import may have been removed or the link is out of date."
              action={
                <button
                  type="button"
                  onClick={() => applySelect(null)}
                  className="btn btn-secondary btn-sm"
                >
                  Back to imports
                </button>
              }
            />
          ) : (
            <section className="card overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-border px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="card-title">Transactions ({total})</h2>
                    <StatusBadge
                      status={selected.status}
                      label={selected.status === 'Parsing' ? 'Parsing' : undefined}
                    />
                  </div>
                  <div className="mt-1 flex items-start gap-1.5">
                    <p className="min-w-0 flex-1 break-all text-xs text-muted-foreground">
                      {selected.original_filename} · {formatBytes(selected.size_bytes)} · sha256{' '}
                      {selected.sha256.slice(0, 16)}…
                    </p>
                    <CopyButton value={selected.sha256} label="SHA-256" />
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => void onCorrelate()}
                    disabled={!selectedCompleted || correlating}
                    title={!selectedCompleted ? 'Available after parsing completes' : undefined}
                    className="btn btn-secondary btn-sm"
                  >
                    {correlating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {correlating ? 'Correlating...' : 'Correlate'}
                  </button>
                  {selectedCompleted ? (
                    <a href={`#/evidence/${selected.id}/report`} className="btn btn-primary btn-sm">
                      Forensic report
                    </a>
                  ) : (
                    <span
                      aria-disabled="true"
                      title="Available after parsing completes"
                      className="btn btn-primary btn-sm pointer-events-none opacity-50"
                    >
                      Forensic report
                    </span>
                  )}
                </div>
              </div>

              {!selectedCompleted ? (
                <>
                  {selected.status === 'Failed' ? (
                    <div className="px-4 py-5 sm:px-5">
                      <div
                        role="alert"
                        className="rounded-md border border-foreground/60 bg-secondary px-4 py-3.5 text-sm text-foreground"
                      >
                        <p className="font-medium">Parsing failed</p>
                        <p className="mt-1 break-words text-[13px] leading-relaxed">
                          {selected.error ?? 'The statement could not be parsed.'} Remove this
                          import and upload a corrected CSV statement.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-3 px-4 py-5 sm:px-5">
                      {selectedActive ? (
                        <Loader2
                          className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-primary"
                          aria-hidden="true"
                        />
                      ) : null}
                      <p className="text-sm leading-relaxed text-muted-foreground" role="status">
                        Transactions appear after parsing finishes (status: {selected.status}). This
                        page refreshes automatically.
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="space-y-4 px-4 py-4 sm:px-5">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <label>
                        <span className="label">Direction</span>
                        <select
                          value={direction}
                          onChange={(event) => {
                            setDirection(event.target.value)
                            setPage(1)
                            setTxLoading(true)
                          }}
                          aria-label="Direction"
                          className="input"
                        >
                          <option value="">All</option>
                          <option value="debit">Debit</option>
                          <option value="credit">Credit</option>
                        </select>
                      </label>
                      <label>
                        <span className="label">Counterparty contains</span>
                        <input
                          value={counterparty}
                          onChange={(event) => {
                            setCounterparty(event.target.value)
                            setPage(1)
                          }}
                          aria-label="Counterparty"
                          placeholder="e.g. Shop"
                          className="input"
                        />
                      </label>
                      <label>
                        <span className="label">Minimum amount (₹)</span>
                        <input
                          value={minRupees}
                          onChange={(event) => {
                            setMinRupees(event.target.value)
                            setPage(1)
                          }}
                          inputMode="decimal"
                          aria-label="Minimum amount"
                          placeholder="0.00"
                          className="input"
                        />
                      </label>
                    </div>

                    {filtersActive ? (
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-xs text-muted-foreground">
                          {total} matching {pluralize(total, 'transaction')}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            resetFilters()
                            setTxLoading(true)
                          }}
                          className="text-xs font-medium text-primary hover:underline"
                        >
                          Clear filters
                        </button>
                      </div>
                    ) : null}

                    {detailError ? (
                      <ErrorNotice
                        message={detailError}
                        onRetry={() => setRefreshKey((key) => key + 1)}
                      />
                    ) : txLoading && transactions.length === 0 ? (
                      <p
                        className="flex items-center gap-2 rounded-md border border-dashed border-border px-4 py-8 text-sm text-muted-foreground"
                        role="status"
                      >
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Loading transactions...
                      </p>
                    ) : transactions.length === 0 ? (
                      <p className="rounded-md border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                        {filtersActive
                          ? 'No transactions match these filters.'
                          : 'No transactions were parsed from this statement.'}
                      </p>
                    ) : (
                      <div
                        className={`overflow-hidden rounded-md border border-border ${
                          txLoading ? 'opacity-60' : ''
                        }`}
                        aria-busy={txLoading}
                      >
                        <ul className="divider-list">
                          {transactions.map((transaction) => (
                            <li
                              key={transaction.id}
                              className="flex flex-col gap-2.5 bg-card px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-4"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <span className="break-words text-sm font-medium text-foreground">
                                    {transaction.counterparty || 'unknown'}
                                  </span>
                                  <span
                                    className={`badge ${
                                      transaction.direction === 'credit'
                                        ? 'border-foreground/40 bg-secondary text-foreground'
                                        : 'border-border bg-transparent text-muted-foreground'
                                    }`}
                                  >
                                    {transaction.direction}
                                  </span>
                                  {transaction.status_text ? (
                                    <span className="text-[11px] text-muted-foreground">
                                      {transaction.status_text}
                                    </span>
                                  ) : null}
                                </div>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {transaction.occurred_date}
                                  {transaction.occurred_time
                                    ? ` ${transaction.occurred_time}`
                                    : ''}{' '}
                                  · {transaction.source_app} · confidence{' '}
                                  {transaction.parse_confidence}
                                </p>
                                {transaction.upi_reference ? (
                                  <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
                                    ref {transaction.upi_reference}
                                  </p>
                                ) : null}
                              </div>
                              <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                                <span className="font-mono text-sm font-medium tabular-nums text-foreground">
                                  {formatAmount(transaction.amount_minor)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openTransaction(transaction.id)}
                                  className="btn btn-secondary btn-sm"
                                >
                                  Details
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {totalPages > 1 ? (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-xs text-muted-foreground">
                          Showing {showingFrom}–{showingTo} of {total}
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setPage((current) => Math.max(1, current - 1))
                              setTxLoading(true)
                            }}
                            disabled={page <= 1 || txLoading}
                            aria-label="Previous transactions page"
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
                            onClick={() => {
                              setPage((current) => Math.min(totalPages, current + 1))
                              setTxLoading(true)
                            }}
                            disabled={page >= totalPages || txLoading}
                            aria-label="Next transactions page"
                            className="btn btn-secondary btn-sm"
                          >
                            Next
                            <ChevronRight className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div className="border-t border-border px-4 py-5 sm:px-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="card-title text-sm">Fraud indicators (for review)</h3>
                      <span className="badge border-foreground/40 bg-secondary text-foreground">
                        {flags.length} {pluralize(flags.length, 'indicator')}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Indicators are prompts for human review. They are not confirmed fraud.
                    </p>
                    {flags.length === 0 ? (
                      <p className="mt-3 rounded-md border border-dashed border-border px-4 py-5 text-sm text-muted-foreground">
                        No indicators raised. No enabled rule matched these transactions; that does
                        not guarantee the statement is risk-free.
                      </p>
                    ) : (
                      <ul className="mt-3 space-y-3">
                        {flags.map((flag) => (
                          <li
                            key={flag.id}
                            className="rounded-md border border-foreground/25 bg-secondary/60 p-3.5"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-foreground">
                                {flag.rule_title}
                              </span>
                              <span className="badge border-foreground/30 bg-foreground/10 text-foreground">
                                {flag.confidence} confidence
                              </span>
                              <span className="font-mono text-[10.5px] uppercase tracking-[0.05em] text-muted-foreground">
                                indicator for review
                              </span>
                            </div>
                            {flag.evidence ? (
                              <p className="mt-1.5 break-words text-xs leading-relaxed text-muted-foreground">
                                {flag.evidence}
                              </p>
                            ) : null}
                            <p className="mt-2 break-words text-xs leading-relaxed text-foreground">
                              <span className="font-semibold">What to do:</span>{' '}
                              {flag.recommendation}
                            </p>
                            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border pt-2 text-xs text-muted-foreground">
                              <span className="min-w-0 break-words">
                                {flag.transaction.counterparty || 'unknown'} ·{' '}
                                {formatAmount(flag.transaction.amount_minor)} ·{' '}
                                {flag.transaction.occurred_date}
                              </span>
                              <button
                                type="button"
                                onClick={() => openTransaction(flag.transaction.id)}
                                className="font-medium underline underline-offset-2 hover:text-foreground"
                              >
                                View transaction
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              )}

              <div className="border-t border-border px-4 py-5 sm:px-5">
                <h3 className="card-title text-sm">Chain of custody</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Recorded events for this import. The log is kept if the import is removed.
                </p>
                {custody.length === 0 ? (
                  <p className="mt-3 text-sm text-muted-foreground">No custody events recorded.</p>
                ) : (
                  <ol className="mt-3 space-y-3">
                    {custody.map((event) => (
                      <li key={event.id} className="flex gap-3">
                        <span
                          className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/70"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="text-xs text-muted-foreground">
                            <span className="font-semibold text-foreground">{event.action}</span> ·{' '}
                            {formatDateTime(event.created_at)} · {event.actor}
                          </p>
                          {event.detail ? (
                            <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
                              {event.detail}
                            </p>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
