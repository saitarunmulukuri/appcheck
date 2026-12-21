import { useEffect, useState } from 'react'
import { Info, RefreshCw } from 'lucide-react'

import { PageHeader } from '@/components/PageHeader'
import { EmptyState, ErrorBanner, ErrorNotice, LoadingState } from '@/components/States'
import { errorMessage, getRules, type RuleSetting, updateRule } from '@/lib/api'
import { formatDateTime } from '@/lib/format'

export function RulesPage() {
  const [rules, setRules] = useState<RuleSetting[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
  const [pending, setPending] = useState<Record<string, boolean>>({})
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    getRules()
      .then((data) => {
        if (!cancelled) {
          setRules(Array.isArray(data) ? data : [])
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(errorMessage(err, 'Could not load fraud rules.'))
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
  }, [reloadKey])

  const onToggle = async (rule: RuleSetting) => {
    setActionError('')
    setStatusMessage('')
    setPending((current) => ({ ...current, [rule.rule_id]: true }))
    try {
      const updated = await updateRule(rule.rule_id, !rule.enabled)
      setRules((current) =>
        current.map((item) => (item.rule_id === updated.rule_id ? updated : item)),
      )
      setStatusMessage(
        `"${updated.title}" ${updated.enabled ? 'enabled' : 'disabled'}. Indicators for completed imports were refreshed.`,
      )
    } catch (err) {
      setActionError(errorMessage(err, 'Could not update the rule.'))
    } finally {
      setPending((current) => {
        const next = { ...current }
        delete next[rule.rule_id]
        return next
      })
    }
  }

  const enabledCount = rules.filter((rule) => rule.enabled).length

  return (
    <div>
      <PageHeader
        title="Fraud rules"
        description="Transaction indicators are heuristic prompts for review. Enabling or disabling a rule immediately rebuilds indicators for every completed import."
        actions={
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            disabled={loading}
            className="btn btn-secondary btn-sm"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        }
      />

      {actionError ? (
        <div className="mb-4">
          <ErrorBanner message={actionError} onDismiss={() => setActionError('')} />
        </div>
      ) : null}
      {statusMessage ? (
        <p
          role="status"
          className="mb-4 rounded-md border border-foreground/40 bg-secondary px-4 py-3 font-mono text-xs leading-relaxed text-foreground"
        >
          {statusMessage}
        </p>
      ) : null}

      <div className="mb-5 flex items-start gap-2.5 rounded-md border border-border bg-secondary px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p>
          Every flag raised by these rules is an indicator for review, never confirmed fraud.
          Re-evaluating an import rebuilds its indicators from the current data.
        </p>
      </div>

      {loading && rules.length === 0 ? <LoadingState label="Loading fraud rules..." /> : null}

      {error && rules.length === 0 ? (
        <ErrorNotice message={error} onRetry={() => setReloadKey((key) => key + 1)} />
      ) : null}

      {!loading && !error && rules.length === 0 ? (
        <EmptyState
          title="No fraud rules configured"
          description="Rules from the backend will appear here once they are seeded."
        />
      ) : null}

      {rules.length > 0 ? (
        <div className="space-y-4">
          {error ? (
            <ErrorNotice message={error} onRetry={() => setReloadKey((key) => key + 1)} />
          ) : null}
          <p className="text-xs text-muted-foreground">
            {enabledCount} of {rules.length} rules enabled
          </p>
          <ul className={`space-y-3 ${loading ? 'opacity-60' : ''}`}>
            {rules.map((rule) => {
              const busy = Boolean(pending[rule.rule_id])
              return (
                <li key={rule.rule_id} className="card p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h2 className="card-title">{rule.title}</h2>
                        <code className="font-mono text-[11px] text-muted-foreground">
                          {rule.rule_id}
                        </code>
                      </div>
                      <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                        {rule.description}
                      </p>
                      <p className="mt-2 text-[13px] leading-relaxed text-foreground">
                        <span className="font-medium">What to do:</span> {rule.recommendation}
                      </p>
                      <p className="mt-2 text-[11px] text-muted-foreground">
                        Last updated {formatDateTime(rule.updated_at)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-center gap-1">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={rule.enabled}
                        aria-label={`Toggle ${rule.title}`}
                        disabled={busy}
                        onClick={() => void onToggle(rule)}
                        className="flex h-11 w-12 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60"
                      >
                        <span
                          className={`flex h-6 w-11 items-center rounded-full border px-0.5 transition-colors ${
                            rule.enabled ? 'border-primary bg-primary' : 'border-input bg-secondary'
                          }`}
                        >
                          <span
                            className={`h-4 w-4 rounded-full bg-primary-foreground transition-transform ${
                              rule.enabled ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </span>
                      </button>
                      <span className="text-[11px] font-medium text-muted-foreground">
                        {busy ? 'Saving...' : rule.enabled ? 'Enabled' : 'Disabled'}
                      </span>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
