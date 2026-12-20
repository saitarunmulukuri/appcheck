import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'

import { StatusBadge } from '@/components/StatusBadge'
import { TransactionDetailPage } from '@/pages/TransactionDetailPage'
import {
  type CustodyEvent,
  type Evidence,
  type FraudFlag,
  type Transaction,
  deleteEvidence,
  formatAmount,
  getCustody,
  getFlags,
  getTransactions,
  importStatement,
  listEvidence,
} from '@/lib/api'

const ACTIVE_STATUSES = new Set(['Queued', 'Parsing'])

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

export function EvidencePage() {
  const [imports, setImports] = useState<Evidence[]>([])
  const [selected, setSelected] = useState<Evidence | null>(null)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [total, setTotal] = useState(0)
  const [custody, setCustody] = useState<CustodyEvent[]>([])
  const [flags, setFlags] = useState<FraudFlag[]>([])
  const [direction, setDirection] = useState('')
  const [counterparty, setCounterparty] = useState('')
  const [minRupees, setMinRupees] = useState('')
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [detailId, setDetailId] = useState<number | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const refreshImports = useCallback(async () => {
    try {
      setImports((await listEvidence()).items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load imports')
    }
  }, [])

  useEffect(() => {
    void refreshImports()
  }, [refreshImports])

  useEffect(() => {
    if (!selected) {
      return
    }
    let cancelled = false
    const load = async () => {
      try {
        const page = await getTransactions(selected.id, {
          direction: direction || undefined,
          counterparty: counterparty || undefined,
          minAmountMinor: rupeesToMinor(minRupees),
        })
        const events = await getCustody(selected.id)
        const flagRows = await getFlags(selected.id)
        if (!cancelled) {
          setTransactions(page.items)
          setTotal(page.total)
          setCustody(events)
          setFlags(flagRows)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load the import')
        }
      }
    }
    void load()
    const timer = window.setInterval(() => {
      if (ACTIVE_STATUSES.has(selected.status)) {
        void load()
        void refreshImports()
      }
    }, 3000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [selected, direction, counterparty, minRupees, refreshImports])

  const onUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) {
      return
    }
    setError('')
    setUploading(true)
    try {
      const evidence = await importStatement(file)
      await refreshImports()
      setSelected(evidence)
      setDirection('')
      setCounterparty('')
      setMinRupees('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed')
    } finally {
      setUploading(false)
      if (fileInput.current) {
        fileInput.current.value = ''
      }
    }
  }

  const onRemove = async (id: string) => {
    if (!window.confirm('Remove this import and its transactions? The custody log is kept.')) {
      return
    }
    try {
      await deleteEvidence(id)
      if (selected?.id === id) {
        setSelected(null)
        setTransactions([])
        setTotal(0)
        setCustody([])
      }
      await refreshImports()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove the import')
    }
  }

  return (
    <div className="space-y-6">
      {detailId !== null ? (
        <TransactionDetailPage transactionId={detailId} onBack={() => setDetailId(null)} />
      ) : null}
      {detailId !== null ? null : (
        <>
          <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
            <h2 className="mb-3 text-lg font-semibold">Find transaction details</h2>
            <p className="mb-4 text-sm text-muted-foreground">
              Import a statement exported from your payment app or bank (CSV). The file is hashed
              and recorded in the custody log; you can only analyse what you are authorised to.
            </p>
            <label className="block">
              <span className="mb-2 block text-sm font-medium">Statement file (.csv)</span>
              <input
                ref={fileInput}
                type="file"
                accept=".csv"
                aria-label="Statement file"
                onChange={(event) => void onUpload(event)}
                className="block w-full text-sm text-muted-foreground file:mr-3 file:min-h-11 file:rounded-md file:border file:border-border file:bg-secondary file:px-4 file:text-sm file:text-secondary-foreground"
              />
            </label>
            {uploading ? <p className="mt-3 text-sm text-muted-foreground">Importing...</p> : null}
            {error ? <p className="mt-3 break-words text-sm text-destructive">{error}</p> : null}
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
            <h2 className="mb-3 text-lg font-semibold">Imported statements</h2>
            {imports.length === 0 ? (
              <p className="text-sm text-muted-foreground">No statements imported yet.</p>
            ) : (
              <ul className="space-y-3">
                {imports.map((item) => (
                  <li key={item.id} className="rounded-xl border border-border p-4">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <StatusBadge status={item.status} />
                      <span className="text-xs text-muted-foreground">
                        {item.row_count ?? 0} rows
                      </span>
                    </div>
                    <p className="break-words font-medium">{item.original_filename}</p>
                    <p className="break-all font-mono text-xs text-muted-foreground">
                      sha256 {item.sha256.slice(0, 24)}...
                    </p>
                    <button
                      onClick={() => setSelected(item)}
                      className="mt-2 min-h-11 rounded-md border border-border px-4 text-xs"
                    >
                      Open transactions
                    </button>
                    <button
                      onClick={() => void onRemove(item.id)}
                      className="ml-2 mt-2 min-h-11 rounded-md border border-red-300 px-4 text-xs font-medium text-red-700"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {selected ? (
            <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
              <h2 className="mb-3 break-words text-lg font-semibold">
                Transactions ({total}) - {selected.original_filename}
              </h2>
              {selected.status !== 'Completed' ? (
                <p className="mb-3 text-sm text-muted-foreground">
                  Transactions appear after parsing finishes (status: {selected.status}).
                </p>
              ) : null}

              <div className="mb-4 grid gap-3 sm:grid-cols-3">
                <label className="text-sm">
                  <span className="mb-1 block text-muted-foreground">Direction</span>
                  <select
                    value={direction}
                    onChange={(event) => setDirection(event.target.value)}
                    aria-label="Direction"
                    className="min-h-11 w-full rounded-md border border-border bg-background px-3"
                  >
                    <option value="">All</option>
                    <option value="debit">Debit</option>
                    <option value="credit">Credit</option>
                  </select>
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-muted-foreground">Counterparty contains</span>
                  <input
                    value={counterparty}
                    onChange={(event) => setCounterparty(event.target.value)}
                    aria-label="Counterparty"
                    className="min-h-11 w-full rounded-md border border-border bg-background px-3"
                  />
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-muted-foreground">Minimum amount (₹)</span>
                  <input
                    value={minRupees}
                    onChange={(event) => setMinRupees(event.target.value)}
                    inputMode="decimal"
                    aria-label="Minimum amount"
                    className="min-h-11 w-full rounded-md border border-border bg-background px-3"
                  />
                </label>
              </div>

              {transactions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {selected.status === 'Completed'
                    ? 'No transactions match.'
                    : 'No transactions yet.'}
                </p>
              ) : (
                <ul className="space-y-3">
                  {transactions.map((transaction) => (
                    <li key={transaction.id} className="rounded-xl border border-border p-4">
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 break-words font-medium">
                          {transaction.counterparty || 'unknown'}
                        </span>
                        <span className="shrink-0 font-mono">
                          {formatAmount(transaction.amount_minor)}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {transaction.occurred_date}
                        {transaction.occurred_time ? ` ${transaction.occurred_time}` : ''} ·{' '}
                        {transaction.direction} · {transaction.source_app} · confidence{' '}
                        {transaction.parse_confidence}
                      </p>
                      {transaction.upi_reference ? (
                        <p className="break-all font-mono text-xs text-muted-foreground">
                          ref {transaction.upi_reference}
                        </p>
                      ) : null}
                      <button
                        onClick={() => setDetailId(transaction.id)}
                        className="mt-2 min-h-11 rounded-md border border-border px-4 text-xs"
                      >
                        Details
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-6">
                <h3 className="mb-2 text-sm font-semibold">Fraud indicators (for review)</h3>
                {flags.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No indicators raised.</p>
                ) : (
                  <ul className="space-y-3">
                    {flags.map((flag) => (
                      <li
                        key={flag.id}
                        className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm"
                      >
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          <span className="font-medium">{flag.rule_title}</span>
                          <span className="rounded-full border border-amber-300 px-2 py-0.5 text-xs text-amber-800">
                            {flag.confidence} confidence
                          </span>
                          <span className="text-xs text-amber-800">indicator for review</span>
                        </div>
                        {flag.evidence ? (
                          <p className="break-words text-xs text-muted-foreground">
                            {flag.evidence}
                          </p>
                        ) : null}
                        <p className="mt-1 break-words text-xs">
                          <span className="font-medium">What to do:</span> {flag.recommendation}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="mt-6">
                <h3 className="mb-2 text-sm font-semibold">Chain of custody</h3>
                <ol className="space-y-1 text-xs text-muted-foreground">
                  {custody.map((event) => (
                    <li key={event.id} className="break-words">
                      {event.created_at} - <span className="font-medium">{event.action}</span> by{' '}
                      {event.actor}
                      {event.detail ? ` - ${event.detail}` : ''}
                    </li>
                  ))}
                </ol>
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  )
}
