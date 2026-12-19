import { useEffect, useState } from 'react'

import { type TransactionDetail, formatAmount, getTransactionDetail } from '@/lib/api'

interface TransactionDetailPageProps {
  transactionId: number
  onBack: () => void
}

export function TransactionDetailPage({ transactionId, onBack }: TransactionDetailPageProps) {
  const [detail, setDetail] = useState<TransactionDetail | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    getTransactionDetail(transactionId)
      .then((data) => {
        if (!cancelled) {
          setDetail(data)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load the transaction')
        }
      })
    return () => {
      cancelled = true
    }
  }, [transactionId])

  return (
    <div className="space-y-6">
      <button
        onClick={onBack}
        className="min-h-11 rounded-lg border border-border bg-card px-4 text-sm"
      >
        Back to transactions
      </button>

      {error ? <p className="break-words text-sm text-destructive">{error}</p> : null}

      {detail ? (
        <>
          <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
            <h2 className="mb-3 text-lg font-semibold">Transaction #{detail.transaction.id}</h2>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Counterparty</dt>
                <dd>{detail.transaction.counterparty || 'unknown'}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Amount</dt>
                <dd className="font-mono">{formatAmount(detail.transaction.amount_minor)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Date</dt>
                <dd>
                  {detail.transaction.occurred_date}
                  {detail.transaction.occurred_time ? ` ${detail.transaction.occurred_time}` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Direction</dt>
                <dd>{detail.transaction.direction}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Reference</dt>
                <dd className="break-all font-mono text-xs">
                  {detail.transaction.upi_reference ?? '-'}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Verification</dt>
                <dd>{detail.transaction.verification_status}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Evidence source</dt>
                <dd>{detail.transaction.evidence_source}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Parse confidence</dt>
                <dd>{detail.transaction.parse_confidence}</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
            <h2 className="mb-3 text-lg font-semibold">Evidence file</h2>
            <p className="break-words text-sm">{detail.evidence.original_filename}</p>
            <p className="break-all font-mono text-xs text-muted-foreground">
              SHA-256 {detail.evidence.sha256}
            </p>
            <p className="text-xs text-muted-foreground">
              Imported {detail.evidence.created_at} · status {detail.evidence.status}
            </p>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
            <h2 className="mb-3 text-lg font-semibold">Chain of custody</h2>
            <ol className="space-y-3">
              {detail.custody.map((event) => (
                <li key={event.id} className="border-l-2 border-primary pl-3 text-sm">
                  <p className="font-medium">{event.action}</p>
                  <p className="text-xs text-muted-foreground">
                    {event.created_at} · {event.actor}
                  </p>
                  {event.detail ? (
                    <p className="break-words text-xs text-muted-foreground">{event.detail}</p>
                  ) : null}
                </li>
              ))}
            </ol>
          </section>
        </>
      ) : null}
    </div>
  )
}
