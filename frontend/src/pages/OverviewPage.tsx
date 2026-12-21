import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ArrowRight,
  FileSearch2,
  Plus,
  RefreshCw,
  ReceiptText,
  ShieldAlert,
  Smartphone,
  UploadCloud,
} from 'lucide-react'

import { PageHeader } from '@/components/PageHeader'
import { TerminalLine } from '@/components/TerminalLine'
import { SEVERITIES, severityDotClass } from '@/components/SeverityChip'
import { StatusBadge } from '@/components/StatusBadge'
import { ErrorNotice, LoadingState } from '@/components/States'
import { errorMessage, getOverview, type Overview, type Scan } from '@/lib/api'
import { formatDateTime, pluralize } from '@/lib/format'

const riskStyles: Record<string, string> = {
  High: 'border-foreground bg-foreground text-background',
  Medium: 'border-foreground/50 bg-foreground/10 text-foreground',
  Low: 'border-border bg-transparent text-foreground',
}

function totalFindings(counts: Record<string, number> | undefined): number {
  return SEVERITIES.reduce((sum, level) => sum + (counts?.[level] ?? 0), 0)
}

function scanFindingSummary(scan: Scan): string {
  if (scan.status === 'Completed') {
    const counts = scan.severity_counts ?? {}
    const parts = SEVERITIES.filter((level) => (counts[level] ?? 0) > 0).map(
      (level) => `${counts[level]} ${level}`,
    )
    return parts.length > 0 ? parts.join(' · ') : 'No findings recorded'
  }
  if (scan.status === 'Failed') {
    return 'Scan failed'
  }
  return 'Analysis in progress'
}

function StatCard({
  label,
  value,
  hint,
  icon,
}: {
  label: string
  value: number
  hint: string
  icon: ReactNode
}) {
  return (
    <div className="card corner-tick p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="section-label">{label}</p>
        <span className="text-muted-foreground/70">{icon}</span>
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground tabular-nums sm:text-[1.75rem]">
        {value}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{hint}</p>
    </div>
  )
}

export function OverviewPage() {
  const [data, setData] = useState<Overview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setData(await getOverview())
    } catch (err) {
      setError(errorMessage(err, 'Could not load the overview.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div>
      <PageHeader
        title="Overview"
        description="Indicators from static APK analysis and transaction-evidence imports in this workspace."
        actions={
          <>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="btn btn-secondary btn-sm"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh
            </button>
            <a href="#/upload" className="btn btn-primary btn-sm">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Analyse APK
            </a>
          </>
        }
      />

      <div className="mb-6 -mt-2 flex items-center gap-2 border border-border bg-secondary/40 px-3 py-2">
        <TerminalLine text="payshield status --workspace" />
      </div>

      {loading && !data ? <LoadingState label="Loading overview..." /> : null}

      {error && !data ? <ErrorNotice message={error} onRetry={() => void load()} /> : null}

      {data ? (
        <div className="space-y-6">
          {error ? <ErrorNotice message={error} onRetry={() => void load()} /> : null}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <StatCard
              label="Scans"
              value={data.scans_total}
              hint={
                data.scans_total === 0
                  ? 'No APK scans yet'
                  : `${data.scans_completed} completed${
                      data.scans_active > 0 ? ` · ${data.scans_active} in progress` : ''
                    }${data.scans_failed > 0 ? ` · ${data.scans_failed} failed` : ''}`
              }
              icon={<FileSearch2 className="h-4 w-4" aria-hidden="true" />}
            />
            <StatCard
              label="Apps"
              value={data.apps_total}
              hint="Grouped by package name"
              icon={<Smartphone className="h-4 w-4" aria-hidden="true" />}
            />
            <StatCard
              label="Findings"
              value={totalFindings(data.severity_counts)}
              hint={
                totalFindings(data.severity_counts) === 0
                  ? 'No findings recorded'
                  : `${data.severity_counts.Critical ?? 0} Critical · ${data.severity_counts.High ?? 0} High`
              }
              icon={<ShieldAlert className="h-4 w-4" aria-hidden="true" />}
            />
            <StatCard
              label="Transactions"
              value={data.evidence.transactions}
              hint={`${data.evidence.imports} ${pluralize(data.evidence.imports, 'statement')} · ${data.evidence.indicators} ${pluralize(data.evidence.indicators, 'indicator')}`}
              icon={<ReceiptText className="h-4 w-4" aria-hidden="true" />}
            />
          </div>

          {data.scans_total === 0 && data.evidence.imports === 0 ? (
            <section className="card p-6 sm:p-8">
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                Start with an APK or a statement
              </h2>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                Upload an authorised Android test build (DIVA, InsecureBankv2 or OVAA) for a static
                scan, or import a CSV transaction statement to review indicators for fraud-review
                triage. Everything shown here is computed from real stored results.
              </p>
              <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                <a href="#/upload" className="btn btn-primary">
                  <UploadCloud className="h-4 w-4" aria-hidden="true" />
                  Upload an APK
                </a>
                <a href="#/evidence" className="btn btn-secondary">
                  <ReceiptText className="h-4 w-4" aria-hidden="true" />
                  Import a statement
                </a>
              </div>
            </section>
          ) : (
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="space-y-6 lg:col-span-2">
                <section className="card overflow-hidden">
                  <div className="border-b border-border px-4 py-4 sm:px-5">
                    <h2 className="card-title">Findings by severity</h2>
                    <p className="card-description">
                      Across the latest completed scan for each application.
                    </p>
                  </div>
                  <div className="px-4 py-4 sm:px-5 sm:py-5">
                    {totalFindings(data.severity_counts) === 0 ? (
                      <p className="text-sm text-muted-foreground">No findings recorded yet.</p>
                    ) : (
                      <>
                        <div
                          className="flex h-2.5 w-full overflow-hidden rounded-full bg-secondary"
                          role="img"
                          aria-label="Severity distribution across latest completed scans"
                        >
                          {SEVERITIES.map((level) => {
                            const count = data.severity_counts[level] ?? 0
                            if (count === 0) {
                              return null
                            }
                            return (
                              <div
                                key={level}
                                className={severityDotClass(level)}
                                style={{
                                  width: `${(count / totalFindings(data.severity_counts)) * 100}%`,
                                }}
                                title={`${level}: ${count}`}
                              />
                            )
                          })}
                        </div>
                        <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-5">
                          {SEVERITIES.map((level) => (
                            <div key={level} className="flex items-center gap-2">
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${severityDotClass(level)}`}
                                aria-hidden="true"
                              />
                              <dt className="text-xs text-muted-foreground">{level}</dt>
                              <dd className="ml-auto text-sm font-semibold tabular-nums text-foreground">
                                {data.severity_counts[level] ?? 0}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </>
                    )}
                  </div>
                </section>

                <section className="card overflow-hidden">
                  <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-5">
                    <div>
                      <h2 className="card-title">Recent scans</h2>
                      <p className="card-description">
                        Newest uploads and their indicative results.
                      </p>
                    </div>
                    <a href="#/scans" className="link shrink-0 text-[13px]">
                      View all
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                  {data.recent_scans.length === 0 ? (
                    <p className="px-4 py-6 text-sm text-muted-foreground sm:px-5">
                      No scans yet. Upload an APK to begin.
                    </p>
                  ) : (
                    <ul className="divider-list">
                      {data.recent_scans.map((scan) => (
                        <li
                          key={scan.scan_id}
                          className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4 sm:px-5"
                        >
                          <a
                            href={`#/scans/${scan.scan_id}`}
                            className="group min-w-0 flex-1 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                          >
                            <p className="truncate text-sm font-medium text-foreground group-hover:text-primary">
                              {scan.application_name ?? scan.filename}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-muted-foreground">
                              {scan.filename} · {formatDateTime(scan.created_at)}
                            </p>
                          </a>
                          <div className="flex shrink-0 items-center gap-3">
                            <span className="text-xs text-muted-foreground">
                              {scanFindingSummary(scan)}
                            </span>
                            <StatusBadge status={scan.status} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              <div className="space-y-6">
                <section className="card overflow-hidden">
                  <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-5">
                    <div>
                      <h2 className="card-title">Apps</h2>
                      <p className="card-description">
                        {data.apps_total} {pluralize(data.apps_total, 'application')} tracked
                      </p>
                    </div>
                    <a href="#/apps" className="link shrink-0 text-[13px]">
                      View all
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                  {data.apps.length === 0 ? (
                    <p className="px-4 py-6 text-sm text-muted-foreground sm:px-5">
                      No applications yet.
                    </p>
                  ) : (
                    <ul className="divider-list">
                      {data.apps.slice(0, 5).map((app) => (
                        <li key={app.key} className="px-4 py-3.5 sm:px-5">
                          <div className="flex items-start justify-between gap-3">
                            <a
                              href={`#/scans/${app.latest_scan.scan_id}`}
                              className="group min-w-0 flex-1 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                            >
                              <p className="truncate text-sm font-medium text-foreground group-hover:text-primary">
                                {app.name}
                              </p>
                              <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                                {app.package_name ?? app.latest_scan.filename}
                              </p>
                            </a>
                            {app.risk_level ? (
                              <span
                                className={`badge shrink-0 ${
                                  riskStyles[app.risk_level] ??
                                  'border-border bg-transparent text-muted-foreground'
                                }`}
                              >
                                {app.risk_level} risk
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <StatusBadge status={app.latest_scan.status} />
                            <span className="text-xs text-muted-foreground">
                              {app.scan_count} {pluralize(app.scan_count, 'scan')}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="card overflow-hidden">
                  <div className="border-b border-border px-4 py-4 sm:px-5">
                    <h2 className="card-title">Transaction evidence</h2>
                    <p className="card-description">Totals from imported CSV statements.</p>
                  </div>
                  <dl className="grid grid-cols-3 divide-x divide-border px-2 py-4 sm:px-4">
                    <div className="px-2 text-center">
                      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">
                        Imports
                      </dt>
                      <dd className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                        {data.evidence.imports}
                      </dd>
                    </div>
                    <div className="px-2 text-center">
                      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">
                        Transactions
                      </dt>
                      <dd className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                        {data.evidence.transactions}
                      </dd>
                    </div>
                    <div className="px-2 text-center">
                      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">
                        Indicators
                      </dt>
                      <dd className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                        {data.evidence.indicators}
                      </dd>
                    </div>
                  </dl>
                  <div className="border-t border-border px-4 py-3 sm:px-5">
                    <a href="#/evidence" className="link text-[13px]">
                      Open transaction evidence
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </section>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}
