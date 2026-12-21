import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, FileText, Link2 } from 'lucide-react'

import { StatusBadge } from '@/components/StatusBadge'
import { CopyButton } from '@/components/CopyButton'
import { EmptyState, ErrorNotice, LoadingState } from '@/components/States'
import {
  type FraudFlag,
  type TransactionDetail,
  type TransactionMatch,
  errorMessage,
  formatAmount,
  getFlags,
  getMatches,
  getTransactionDetail,
} from '@/lib/api'
import { formatBytes, formatDateTime, pluralize } from '@/lib/format'

interface TransactionDetailPageProps {
  transactionId: number
  onBack: () => void
  onEvidenceLoaded?: (evidenceId: string) => void
}

function humanize(value: string): string {
  const spaced = value.replace(/_/g, ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

const directionStyles: Record<string, string> = {
  credit: 'border-foreground/40 bg-secondary text-foreground',
  debit: 'border-border bg-transparent text-muted-foreground',
}

export function TransactionDetailPage({
  transactionId,
  onBack,
  onEvidenceLoaded,
}: TransactionDetailPageProps) {
  const [detail, setDetail] = useState<TransactionDetail | null>(null)
  const [matches, setMatches] = useState<TransactionMatch[]>([])
  const [flags, setFlags] = useState<FraudFlag[]>([])
  const [relatedLoading, setRelatedLoading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const onEvidenceLoadedRef = useRef(onEvidenceLoaded)

  useEffect(() => {
    onEvidenceLoadedRef.current = onEvidenceLoaded
  }, [onEvidenceLoaded])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    setDetail(null)
    setMatches([])
    setFlags([])
    getTransactionDetail(transactionId)
      .then((data) => {
        if (cancelled) {
          return
        }
        setDetail(data)
        onEvidenceLoadedRef.current?.(data.evidence.id)
        setRelatedLoading(true)
        Promise.all([
          getMatches(transactionId).catch(() => [] as TransactionMatch[]),
          getFlags(data.evidence.id).catch(() => [] as FraudFlag[]),
        ]).then(([matchRows, flagRows]) => {
          if (cancelled) {
            return
          }
          setMatches(Array.isArray(matchRows) ? matchRows : [])
          setFlags(Array.isArray(flagRows) ? flagRows : [])
          setRelatedLoading(false)
        })
      })
      .catch((err) => {
        if (!cancelled) {
          setError(errorMessage(err, 'Could not load the transaction.'))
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
  }, [transactionId, reloadKey])

  const transactionFlags = detail
    ? flags.filter((flag) => flag.transaction.id === detail.transaction.id)
    : []

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={onBack} className="btn btn-secondary btn-sm">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to transactions
        </button>
        {detail ? (
          <a href={`#/evidence/${detail.evidence.id}`} className="btn btn-ghost btn-sm">
            Open import
          </a>
        ) : null}
        {detail?.evidence.status === 'Completed' ? (
          <a href={`#/evidence/${detail.evidence.id}/report`} className="btn btn-ghost btn-sm">
            <FileText className="h-4 w-4" aria-hidden="true" />
            Forensic report
          </a>
        ) : null}
      </div>

      {loading && !detail ? <LoadingState label="Loading transaction..." /> : null}

      {error && !detail ? (
        <ErrorNotice message={error} onRetry={() => setReloadKey((key) => key + 1)} />
      ) : null}

      {detail ? (
        <div className="space-y-6">
          <header className="animate-page-in">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="page-title">Transaction #{detail.transaction.id}</h1>
              <span
                className={`badge ${
                  directionStyles[detail.transaction.direction] ??
                  'border-border bg-transparent text-muted-foreground'
                }`}
              >
                {detail.transaction.direction}
              </span>
            </div>
            <p className="page-description">
              {detail.transaction.occurred_date} · {detail.transaction.source_app} · parsed from{' '}
              {detail.evidence.original_filename}
            </p>
          </header>

          <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
            <div className="space-y-6 lg:col-span-2">
              <section className="card overflow-hidden">
                <div className="border-b border-border px-4 py-4 sm:px-5">
                  <h2 className="card-title">Transaction details</h2>
                  <p className="card-description">
                    Values as parsed from the imported statement row. Verification status is
                    recorded per transaction and is not a bank confirmation.
                  </p>
                </div>
                <dl className="grid gap-x-6 gap-y-4 px-4 py-4 sm:grid-cols-2 sm:px-5 sm:py-5">
                  <div>
                    <dt className="text-xs text-muted-foreground">Counterparty</dt>
                    <dd className="mt-0.5 break-words text-sm font-medium text-foreground">
                      {detail.transaction.counterparty || 'unknown'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Amount</dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-foreground">
                      {formatAmount(detail.transaction.amount_minor)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Date</dt>
                    <dd className="mt-0.5 text-sm text-foreground">
                      {detail.transaction.occurred_date}
                      {detail.transaction.occurred_time
                        ? ` ${detail.transaction.occurred_time}`
                        : ''}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Direction</dt>
                    <dd className="mt-0.5 text-sm text-foreground">
                      {detail.transaction.direction}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Reference</dt>
                    <dd className="mt-0.5 flex items-start gap-1.5 font-mono text-xs text-foreground">
                      <span className="min-w-0 flex-1 break-all">
                        {detail.transaction.upi_reference ?? '-'}
                      </span>
                      {detail.transaction.upi_reference ? (
                        <CopyButton value={detail.transaction.upi_reference} label="reference" />
                      ) : null}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Status text</dt>
                    <dd className="mt-0.5 break-words text-sm text-foreground">
                      {detail.transaction.status_text ?? '-'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Verification</dt>
                    <dd className="mt-0.5">
                      <span className="badge border-border bg-transparent text-muted-foreground">
                        {detail.transaction.verification_status}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Source app</dt>
                    <dd className="mt-0.5 text-sm text-foreground">
                      {detail.transaction.source_app}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Evidence source</dt>
                    <dd className="mt-0.5 text-sm text-foreground">
                      {detail.transaction.evidence_source}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Parse confidence</dt>
                    <dd className="mt-0.5 text-sm text-foreground">
                      {detail.transaction.parse_confidence}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Statement row</dt>
                    <dd className="mt-0.5 text-sm text-foreground">
                      {detail.transaction.row_number}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Transaction ID</dt>
                    <dd className="mt-0.5 flex items-start gap-1.5 font-mono text-xs text-foreground">
                      <span className="min-w-0 flex-1 break-all">
                        {detail.transaction.transaction_id ?? '-'}
                      </span>
                      {detail.transaction.transaction_id ? (
                        <CopyButton
                          value={detail.transaction.transaction_id}
                          label="transaction ID"
                        />
                      ) : null}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="card overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-4 sm:px-5">
                  <div>
                    <h2 className="card-title">Fraud indicators (for review)</h2>
                    <p className="card-description">
                      Indicators are prompts for human review, not confirmed fraud.
                    </p>
                  </div>
                  <span className="badge border-foreground/40 bg-secondary text-foreground">
                    {transactionFlags.length} {pluralize(transactionFlags.length, 'indicator')}
                  </span>
                </div>
                <div className="px-4 py-4 sm:px-5">
                  {relatedLoading ? (
                    <p className="text-sm text-muted-foreground" role="status">
                      Checking indicators...
                    </p>
                  ) : transactionFlags.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No fraud indicators were raised for this transaction. That does not guarantee
                      the transaction is legitimate.
                    </p>
                  ) : (
                    <ul className="space-y-3">
                      {transactionFlags.map((flag) => (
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
                            <span className="font-semibold">What to do:</span> {flag.recommendation}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              <section className="card overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-4 sm:px-5">
                  <div>
                    <h2 className="card-title">Cross-source matches</h2>
                    <p className="card-description">
                      Other imported records linked by a shared reference or a similar amount and
                      date. Review both sources.
                    </p>
                  </div>
                  <span className="badge border-border bg-transparent text-muted-foreground">
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {matches.length} {pluralize(matches.length, 'match', 'matches')}
                  </span>
                </div>
                <div className="px-4 py-4 sm:px-5">
                  {relatedLoading ? (
                    <p className="text-sm text-muted-foreground" role="status">
                      Checking other imports...
                    </p>
                  ) : matches.length === 0 ? (
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      No cross-source matches found. Run correlation on the import to link matching
                      transactions across statements.
                    </p>
                  ) : (
                    <ul className="divider-list">
                      {matches.map((match) => (
                        <li
                          key={match.link_id}
                          className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-foreground">
                                {match.transaction.counterparty || 'unknown'}
                              </span>
                              <span className="badge border-border bg-secondary text-foreground">
                                {humanize(match.match_type)}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {match.confidence} confidence
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {match.transaction.occurred_date}
                              {match.transaction.occurred_time
                                ? ` ${match.transaction.occurred_time}`
                                : ''}{' '}
                              · {match.transaction.source_app} ·{' '}
                              {formatAmount(match.transaction.amount_minor)}
                              {match.transaction.upi_reference
                                ? ` · ref ${match.transaction.upi_reference}`
                                : ''}
                            </p>
                          </div>
                          <a
                            href={`#/transactions/${match.transaction.id}`}
                            className="btn btn-secondary btn-sm shrink-0 self-start sm:self-auto"
                          >
                            Open
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            </div>

            <aside className="space-y-6">
              <section className="card overflow-hidden">
                <div className="border-b border-border px-4 py-4 sm:px-5">
                  <h2 className="card-title">Evidence file</h2>
                  <p className="card-description">The statement this row was parsed from.</p>
                </div>
                <div className="space-y-3 px-4 py-4 text-sm sm:px-5">
                  <div>
                    <p className="section-label">File</p>
                    <p className="mt-1 break-words font-medium text-foreground">
                      {detail.evidence.original_filename}
                    </p>
                  </div>
                  <div>
                    <p className="section-label">SHA-256</p>
                    <div className="mt-1 flex items-start gap-1.5">
                      <p className="min-w-0 flex-1 break-all font-mono text-xs text-muted-foreground">
                        SHA-256 {detail.evidence.sha256}
                      </p>
                      <CopyButton value={detail.evidence.sha256} label="SHA-256" />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    <span className="text-xs text-muted-foreground">
                      {formatBytes(detail.evidence.size_bytes)}
                    </span>
                    <StatusBadge
                      status={detail.evidence.status}
                      label={detail.evidence.status === 'Parsing' ? 'Parsing' : undefined}
                    />
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Added {formatDateTime(detail.evidence.created_at)}
                    {detail.evidence.row_count !== null
                      ? ` · ${detail.evidence.row_count} ${pluralize(detail.evidence.row_count, 'row')}`
                      : ''}
                  </p>
                </div>
              </section>

              <section className="card overflow-hidden">
                <div className="border-b border-border px-4 py-4 sm:px-5">
                  <h2 className="card-title">Chain of custody</h2>
                  <p className="card-description">Recorded events for the evidence file.</p>
                </div>
                <div className="px-4 py-4 sm:px-5">
                  {detail.custody.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No custody events recorded.</p>
                  ) : (
                    <ol className="space-y-3.5">
                      {detail.custody.map((event) => (
                        <li key={event.id} className="border-l-2 border-primary/50 pl-3">
                          <p className="text-sm">
                            <span className="font-semibold text-foreground">{event.action}</span>
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {formatDateTime(event.created_at)} · {event.actor}
                          </p>
                          {event.detail ? (
                            <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
                              {event.detail}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </section>
            </aside>
          </div>
        </div>
      ) : null}

      {!loading && !detail && !error ? (
        <EmptyState
          headingLevel={1}
          title="Transaction not found"
          description="The requested transaction is not available."
        />
      ) : null}
    </div>
  )
}
