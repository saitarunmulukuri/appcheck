import { useEffect, useMemo, useState } from 'react'
import { Plan } from '@/components/Plan'
import { Assistant } from '@/components/Assistant'
import type { KeyboardEvent, ReactNode } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  RefreshCw,
  Trash2,
  UploadCloud,
} from 'lucide-react'

import { FindingsTable } from '@/components/FindingsTable'
import { EngineStatusGrid } from '@/components/EngineStatusGrid'
import { FindingRelationshipGraph } from '@/components/FindingRelationshipGraph'
import { PermissionsPanel } from '@/components/PermissionsPanel'
import { CopyButton } from '@/components/CopyButton'
import { PageHeader } from '@/components/PageHeader'
import { ProgressCard } from '@/components/ProgressCard'
import { ResultsPanel } from '@/components/ResultsPanel'
import { SEVERITIES, SeverityChip, SeverityTile } from '@/components/SeverityChip'
import { StatusBadge } from '@/components/StatusBadge'
import { ErrorNotice, LoadingState } from '@/components/States'
import {
  deleteScan,
  errorMessage,
  getAllFindings,
  getAssessment,
  getFindingGraph,
  getScan,
  getScanEngines,
  getScanPermissions,
  getSummary,
  isAnalyzableStatus,
  isTerminal,
  listScans,
  type Finding,
  type FindingGraphResponse,
  type Scan,
  type ScanEngine,
  type ScanPermissionsResponse,
  type SecurityAssessment,
  type Summary,
} from '@/lib/api'
import { diffFindings } from '@/lib/diff'
import { formatBytes, formatDateTime, pluralize } from '@/lib/format'
import { navigate, useRoute } from '@/lib/router'

const POLL_MS = 3000

const riskStyles: Record<string, string> = {
  High: 'border-foreground bg-foreground text-background',
  Medium: 'border-foreground/50 bg-foreground/10 text-foreground',
  Low: 'border-border bg-transparent text-foreground',
}

const ruleStatusStyles: Record<string, string> = {
  triggered: 'border-foreground bg-foreground text-background',
  not_observed: 'border-border bg-transparent text-muted-foreground',
  manual_review: 'border-foreground/50 bg-foreground/10 text-foreground',
}

const ruleStatusLabels: Record<string, string> = {
  triggered: 'Triggered',
  not_observed: 'Not observed',
  manual_review: 'Manual review',
}

const supportLabels: Record<string, string> = {
  supported: 'Supported',
  partial: 'Partial',
  manual_review: 'Manual review',
}

type DetailTab = 'findings' | 'assessment' | 'details'

function appKeyOf(scan: Scan): string {
  return scan.package_name ?? scan.application_name ?? scan.filename
}

export function ScanDetailPage({ scanId }: { scanId: string }) {
  const route = useRoute()
  const tabFromUrl: DetailTab =
    route.query.get('tab') === 'assessment'
      ? 'assessment'
      : route.query.get('tab') === 'details'
        ? 'details'
        : 'findings'
  const [scan, setScan] = useState<Scan | null>(null)
  const [summary, setSummary] = useState<Summary | null>(null)
  const [findings, setFindings] = useState<Finding[]>([])
  const [engines, setEngines] = useState<ScanEngine[]>([])
  const [permissionsData, setPermissionsData] = useState<ScanPermissionsResponse | null>(null)
  const [graph, setGraph] = useState<FindingGraphResponse | null>(null)
  const [assessment, setAssessment] = useState<SecurityAssessment | null>(null)
  const [previousFindings, setPreviousFindings] = useState<Finding[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [resultsLoading, setResultsLoading] = useState(false)
  const [assessmentLoading, setAssessmentLoading] = useState(false)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [tab, setTab] = useState<DetailTab>(tabFromUrl)
  const [severity, setSeverity] = useState('')
  const [engineFilter, setEngineFilter] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  const changeTab = (next: DetailTab) => {
    setTab(next)
    navigate(`/scans/${scanId}${next === 'findings' ? '' : `?tab=${next}`}`, { replace: true })
  }

  useEffect(() => {
    if (tab !== 'assessment' || !scan || !isAnalyzableStatus(scan.status) || assessment) return
    let cancelled = false
    setAssessmentLoading(true)
    void getAssessment(scanId)
      .then((data) => {
        if (!cancelled) setAssessment(data)
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setAssessmentLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [tab, scan, assessment, scanId, reloadKey])

  useEffect(() => {
    if (!scan || !isAnalyzableStatus(scan.status) || resultsLoading || !summary) return
    let cancelled = false
    const current = scan
    async function loadPrevious() {
      try {
        const page = await listScans({ page: 1, pageSize: 100 })
        const key = appKeyOf(current)
        const previous = page.items
          .filter(
            (candidate) =>
              candidate.scan_id !== current.scan_id &&
              isAnalyzableStatus(candidate.status) &&
              appKeyOf(candidate) === key &&
              new Date(candidate.created_at).getTime() < new Date(current.created_at).getTime(),
          )
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0]
        if (previous) {
          const previousPage = await getAllFindings(previous.scan_id)
          if (!cancelled) setPreviousFindings(previousPage.items)
        } else {
          if (!cancelled) setPreviousFindings(null)
        }
      } catch {
        if (!cancelled) setPreviousFindings(null)
      }
    }
    void loadPrevious()
    return () => {
      cancelled = true
    }
  }, [scan, summary, resultsLoading])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    setActionError('')
    setScan(null)
    setSummary(null)
    setFindings([])
    setEngines([])
    setPermissionsData(null)
    setGraph(null)
    setAssessment(null)
    setAssessmentLoading(false)
    setPreviousFindings(null)
    setResultsLoading(false)
    setSeverity('')
    setEngineFilter('')
    void getScan(scanId)
      .then((current) => {
        if (!cancelled) setScan(current)
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err, 'Could not load the scan.'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [scanId, reloadKey])

  useEffect(() => {
    if (!scan || isTerminal(scan.status)) return
    let cancelled = false
    let timer: number
    function schedule() {
      timer = window.setTimeout(async () => {
        try {
          const latest = await getScan(scanId)
          if (!cancelled) setScan(latest)
        } catch {
          if (!cancelled) schedule()
        }
      }, POLL_MS)
    }
    schedule()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [scan, scanId])

  useEffect(() => {
    if (!scan || !isAnalyzableStatus(scan.status)) return
    let cancelled = false
    setResultsLoading(true)
    void Promise.all([
      getSummary(scanId),
      getAllFindings(scanId),
      getScanEngines(scanId).catch(() => null),
      getScanPermissions(scanId).catch(() => null),
      getFindingGraph(scanId).catch(() => null),
    ])
      .then(([risk, page, engRes, permRes, graphRes]) => {
        if (cancelled) return
        setSummary(risk)
        setFindings(page.items)
        setEngines(engRes?.engines ?? [])
        setPermissionsData(permRes)
        setGraph(graphRes)
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err, 'Could not load the scan results.'))
      })
      .finally(() => {
        if (!cancelled) setResultsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [scan, scanId, reloadKey])

  const counts = useMemo(() => {
    const source = summary?.severity_counts ?? scan?.severity_counts ?? {}
    return Object.fromEntries(SEVERITIES.map((level) => [level, source[level] ?? 0])) as Record<
      string,
      number
    >
  }, [summary, scan])

  const visibleFindings = useMemo(
    () =>
      findings.filter((finding) => {
        if (severity && finding.severity !== severity) return false
        if (engineFilter) {
          const itemEngines =
            finding.contributing_engines && finding.contributing_engines.length > 0
              ? finding.contributing_engines
              : [finding.source]
          if (!itemEngines.includes(engineFilter)) return false
        }
        return true
      }),
    [findings, severity, engineFilter],
  )

  const diff = useMemo(() => diffFindings(findings, previousFindings), [findings, previousFindings])

  const onDelete = async () => {
    if (!scan) {
      return
    }
    if (!window.confirm('Remove this scan, its APK and its report?')) {
      return
    }
    setActionError('')
    setDeleting(true)
    try {
      await deleteScan(scan.scan_id)
      navigate('/scans')
    } catch (err) {
      setActionError(errorMessage(err, 'Could not remove the scan.'))
    } finally {
      setDeleting(false)
    }
  }

  const isCompleted = scan ? isAnalyzableStatus(scan.status) : false
  const triggeredRules = assessment
    ? assessment.rules.filter((rule) => rule.status === 'triggered').length
    : 0
  const notObservedRules = assessment
    ? assessment.rules.filter((rule) => rule.status === 'not_observed').length
    : 0
  const manualRules = assessment
    ? assessment.rules.filter((rule) => rule.status === 'manual_review').length
    : 0

  const tabs: { id: DetailTab; label: string }[] = [
    { id: 'findings', label: `Findings (${findings.length})` },
    { id: 'assessment', label: 'Assessment' },
    { id: 'details', label: 'Scan details' },
  ]

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
    if (!keys.includes(event.key)) {
      return
    }
    event.preventDefault()
    const nextIndex =
      event.key === 'ArrowLeft'
        ? (index - 1 + tabs.length) % tabs.length
        : event.key === 'ArrowRight'
          ? (index + 1) % tabs.length
          : event.key === 'Home'
            ? 0
            : tabs.length - 1
    const next = tabs[nextIndex]
    changeTab(next.id)
    document.getElementById(`tab-${next.id}`)?.focus()
  }

  return (
    <div>
      <PageHeader
        back={{ href: '/scans', label: 'Scan history' }}
        title={
          scan ? (scan.application_name ?? scan.filename) : loading ? 'Loading scan...' : 'Scan'
        }
        description={
          scan
            ? [
                scan.package_name,
                `version ${scan.version_name ?? 'unknown'}${
                  scan.version_code !== null ? ` (${scan.version_code})` : ''
                }`,
                scan.filename,
              ]
                .filter(Boolean)
                .join(' · ')
            : undefined
        }
        actions={
          scan ? (
            <>
              {isCompleted ? (
                <a href={`#/scans/${scan.scan_id}/report`} className="btn btn-primary btn-sm">
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  View report
                </a>
              ) : null}
              <button
                type="button"
                onClick={() => void onDelete()}
                disabled={deleting}
                className="btn btn-danger btn-sm"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {deleting ? 'Deleting...' : 'Delete scan'}
              </button>
            </>
          ) : null
        }
      />

      {actionError ? (
        <div className="mb-4">
          <ErrorNotice message={actionError} />
        </div>
      ) : null}

      {loading && !scan ? <LoadingState label="Loading scan..." /> : null}

      {error && !scan ? (
        <ErrorNotice message={error} onRetry={() => setReloadKey((key) => key + 1)} />
      ) : null}

      {scan ? (
        <div className="space-y-6">
          {error ? (
            <ErrorNotice message={error} onRetry={() => setReloadKey((key) => key + 1)} />
          ) : null}

          {!isTerminal(scan.status) ? (
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <ProgressCard status={scan.status} />
              </div>
              <aside className="card p-5">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <h2 className="card-title">Automatic updates</h2>
                </div>
                <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                  The scan is running on the backend. This page checks for progress every few
                  seconds and shows the findings as soon as the scan finishes.
                </p>
                <dl className="mt-4 space-y-2 border-t border-border pt-3 text-xs">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Status</dt>
                    <dd>
                      <StatusBadge status={scan.status} />
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Uploaded</dt>
                    <dd className="text-right text-foreground">
                      {formatDateTime(scan.created_at)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Size</dt>
                    <dd className="text-foreground">{formatBytes(scan.size_bytes)}</dd>
                  </div>
                </dl>
              </aside>
            </div>
          ) : null}

          {scan.status === 'Failed' ? (
            <section className="card flex flex-col items-start gap-4 p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center border border-foreground/50 bg-secondary text-foreground">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="card-title text-base">Scan failed</h2>
                  <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                    The scanner did not finish this scan, so no findings, assessment or report were
                    produced. Check the scanner status in Settings, then upload the APK again to
                    retry.
                  </p>
                  {scan.error ? (
                    <div className="mt-3 border border-border bg-secondary/60 px-3 py-2.5">
                      <p className="section-label">Technical detail</p>
                      <p className="mt-1 break-words font-mono text-[11px] leading-relaxed text-muted-foreground">
                        {scan.error}
                      </p>
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <a href="#/upload" className="btn btn-primary btn-sm">
                  <UploadCloud className="h-4 w-4" aria-hidden="true" />
                  Upload APK again
                </a>
                <a href="#/settings" className="btn btn-secondary btn-sm">
                  Check system status
                </a>
              </div>
            </section>
          ) : null}

          {isCompleted ? (
            <>
              {resultsLoading && !summary ? <LoadingState label="Loading results..." /> : null}

              {scan?.status === 'Partial' || summary?.scan_completeness === 'partial' ? (
                <div
                  role="status"
                  className="flex items-start gap-3 rounded-md border border-amber-500/50 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-foreground"
                >
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-500"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold">
                      Partial multi-engine scan (
                      {summary?.completed_engines ??
                        engines.filter((e) => e.status === 'COMPLETED').length}{' '}
                      of {summary?.total_engines ?? engines.length} engines completed)
                    </p>
                    <p className="mt-0.5 text-muted-foreground">
                      One or more analysis engines failed or were unavailable. Findings from the
                      completed engines are shown below; missing engines must not be interpreted as
                      safe coverage.
                    </p>
                  </div>
                </div>
              ) : null}

              {summary ? (
                <section className="card p-4 sm:p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {summary.grade ? (
                          <span className="badge border-primary bg-primary px-2.5 py-1 font-mono text-[13px] font-bold text-primary-foreground">
                            Grade {summary.grade}
                            {summary.score !== null && summary.score !== undefined
                              ? ` · Risk ${summary.score}/100`
                              : ''}
                          </span>
                        ) : null}
                        <span
                          className={`badge px-2.5 py-1 text-[13px] font-semibold ${
                            riskStyles[summary.risk_level] ??
                            'border-border bg-transparent text-muted-foreground'
                          }`}
                        >
                          {summary.risk_level} risk
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {summary.scan_completeness === 'partial'
                            ? 'Partial engine score'
                            : 'Indicative risk score'}
                        </span>
                      </div>
                      <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
                        Deterministic scoring deducts weighted security findings (Critical 10, High
                        7, Medium 4, Low 2, scaled by confidence). Permission declarations never
                        reduce the score. A high score does not prove the app is safe.
                      </p>
                      {summary.engine_contributions &&
                      Object.keys(summary.engine_contributions).length > 0 ? (
                        <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
                          {Object.entries(summary.engine_contributions).map(([eng, count]) => (
                            <span
                              key={eng}
                              className="rounded border border-border bg-secondary/40 px-2 py-0.5 font-mono text-foreground"
                            >
                              {eng}: {count} finding{count === 1 ? '' : 's'}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                    <div className="grid w-full grid-cols-5 gap-1.5 sm:gap-2 lg:w-auto lg:min-w-[350px]">
                      {SEVERITIES.map((level) => (
                        <SeverityTile key={level} severity={level} count={counts[level] ?? 0} />
                      ))}
                    </div>
                  </div>

                  {summary.triggering_findings.length > 0 ? (
                    <div className="mt-4 border-t border-border pt-3">
                      <p className="section-label">Triggering findings</p>
                      <ul className="mt-2 space-y-1.5">
                        {summary.triggering_findings.map((item) => (
                          <li
                            key={item.id}
                            className="flex min-w-0 flex-wrap items-center gap-2 text-sm"
                          >
                            <SeverityChip severity={item.severity} />
                            <span className="min-w-0 break-words text-foreground">
                              {item.title}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </section>
              ) : null}

              <EngineStatusGrid
                engines={engines}
                scanCompleteness={summary?.scan_completeness ?? scan?.scan_completeness}
              />

              {summary ? (
                <>
                  <Plan findings={findings} />
                  <Assistant scanId={scanId} />
                  <div
                    role="tablist"
                    aria-label="Scan result sections"
                    className="flex gap-1 overflow-x-auto border-b border-border"
                  >
                    {tabs.map((item, index) => {
                      const active = tab === item.id
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="tab"
                          id={`tab-${item.id}`}
                          aria-selected={active}
                          aria-controls={`panel-${item.id}`}
                          tabIndex={active ? 0 : -1}
                          onClick={() => changeTab(item.id)}
                          onKeyDown={(event) => onTabKeyDown(event, index)}
                          className={`-mb-px inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            active
                              ? 'border-primary text-foreground'
                              : 'border-transparent text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {item.label}
                        </button>
                      )
                    })}
                  </div>

                  {tab === 'findings' ? (
                    <div role="tabpanel" id="panel-findings" aria-labelledby="tab-findings">
                      {findings.length === 0 ? (
                        <section className="card flex items-start gap-3 p-5 sm:p-6">
                          <CheckCircle2
                            className="mt-0.5 h-5 w-5 shrink-0 text-foreground"
                            aria-hidden="true"
                          />
                          <div>
                            <h2 className="card-title">No findings were reported for this scan</h2>
                            <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
                              The static checks recorded nothing to flag. That is not proof the app
                              is secure: static analysis cannot observe runtime behaviour.
                            </p>
                          </div>
                        </section>
                      ) : (
                        <div className="space-y-6">
                          {previousFindings !== null ? (
                            <p className="text-xs text-muted-foreground">
                              Compared with the previous completed scan of this app: Diff shows New,
                              Changed or Unchanged findings.
                            </p>
                          ) : null}
                          <div className="md:hidden">
                            <ResultsPanel
                              riskLevel={summary.risk_level}
                              counts={counts}
                              findings={visibleFindings}
                              severity={severity}
                              onSeverityChange={setSeverity}
                              engine={engineFilter}
                              onEngineChange={setEngineFilter}
                              diff={diff}
                            />
                          </div>
                          <div className="hidden md:block">
                            <FindingsTable
                              findings={visibleFindings}
                              counts={counts}
                              severity={severity}
                              onSeverityChange={setSeverity}
                              engine={engineFilter}
                              onEngineChange={setEngineFilter}
                              onExport={() => navigate(`/scans/${scan.scan_id}/report`)}
                              exportDisabled={false}
                              diff={diff}
                            />
                          </div>
                        </div>
                      )}

                      <div className="mt-6 space-y-6">
                        <FindingRelationshipGraph graph={graph} loading={resultsLoading} />
                        <PermissionsPanel
                          permissions={permissionsData?.items ?? []}
                          note={permissionsData?.note}
                        />
                      </div>
                    </div>
                  ) : null}

                  {tab === 'assessment' ? (
                    <div
                      role="tabpanel"
                      id="panel-assessment"
                      aria-labelledby="tab-assessment"
                      className="space-y-6"
                    >
                      {assessment ? (
                        <>
                          <section className="card overflow-hidden">
                            <div className="flex flex-col gap-2 border-b border-border px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                              <div>
                                <h2 className="card-title">Security-rule assessment</h2>
                                <p className="card-description">
                                  {triggeredRules} triggered · {notObservedRules} not observed ·{' '}
                                  {manualRules} manual review. “Not observed” means no matching
                                  finding was reported, not that the control exists.
                                </p>
                              </div>
                            </div>
                            <div className="hidden border-b border-border bg-secondary/40 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground md:grid md:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)_minmax(0,0.8fr)_auto] md:items-center md:gap-4">
                              <span>Rule</span>
                              <span>MASVS</span>
                              <span>Scanner support</span>
                              <span className="text-right">Status</span>
                            </div>
                            <ul className="divider-list">
                              {assessment.rules.map((rule) => (
                                <li
                                  key={rule.id}
                                  className="grid gap-2 px-4 py-3.5 md:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)_minmax(0,0.8fr)_auto] md:items-center md:gap-4 md:px-5"
                                >
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-foreground">
                                      {rule.title}
                                    </p>
                                    <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                                      {rule.id}
                                    </p>
                                    {rule.status === 'triggered' && rule.finding_ids.length > 0 ? (
                                      <p className="mt-1 text-xs text-muted-foreground">
                                        Linked to {rule.finding_ids.length}{' '}
                                        {pluralize(rule.finding_ids.length, 'finding')}
                                      </p>
                                    ) : null}
                                  </div>
                                  <code className="text-xs text-muted-foreground">
                                    {rule.masvs}
                                  </code>
                                  <span className="text-xs text-muted-foreground">
                                    {supportLabels[rule.support] ?? rule.support}
                                  </span>
                                  <div className="md:text-right">
                                    <span
                                      className={`badge ${
                                        ruleStatusStyles[rule.status] ??
                                        'border-border bg-transparent text-muted-foreground'
                                      }`}
                                    >
                                      {ruleStatusLabels[rule.status] ?? rule.status}
                                    </span>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          </section>

                          <section className="card overflow-hidden">
                            <div className="border-b border-border px-4 py-4 sm:px-5">
                              <h2 className="card-title">MASVS coverage</h2>
                              <p className="card-description">
                                Findings reported per MASVS category. A category without findings is
                                not evidence that the control is present.
                              </p>
                            </div>
                            <div className="px-4 py-4 sm:px-5">
                              {Object.keys(assessment.masvs_coverage).length === 0 ? (
                                <p className="text-sm text-muted-foreground">
                                  No findings were mapped to a MASVS category.
                                </p>
                              ) : (
                                <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                  {Object.entries(assessment.masvs_coverage).map(
                                    ([category, count]) => (
                                      <div
                                        key={category}
                                        className="flex items-center justify-between gap-3 rounded-md border border-border bg-secondary/30 px-3 py-2.5"
                                      >
                                        <dt className="break-all font-mono text-xs text-foreground">
                                          {category}
                                        </dt>
                                        <dd className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                                          {count}
                                        </dd>
                                      </div>
                                    ),
                                  )}
                                </dl>
                              )}
                            </div>
                          </section>
                        </>
                      ) : (
                        <p className="card p-5 text-sm text-muted-foreground">
                          {assessmentLoading
                            ? 'Loading assessment...'
                            : 'The assessment is not available for this scan.'}
                        </p>
                      )}
                    </div>
                  ) : null}

                  {tab === 'details' ? (
                    <div role="tabpanel" id="panel-details" aria-labelledby="tab-details">
                      <section className="card overflow-hidden">
                        <div className="border-b border-border px-4 py-4 sm:px-5">
                          <h2 className="card-title">Scan details</h2>
                          <p className="card-description">
                            Stored metadata for this upload. Results are automated indicators, not a
                            security verdict.
                          </p>
                        </div>
                        <dl className="divider-list text-sm">
                          {(
                            [
                              {
                                label: 'Scan ID',
                                value: <code className="break-all text-xs">{scan.scan_id}</code>,
                                copy: scan.scan_id,
                              },
                              {
                                label: 'File',
                                value: <span className="break-all">{scan.filename}</span>,
                              },
                              { label: 'Size', value: formatBytes(scan.size_bytes) },
                              {
                                label: 'SHA-256',
                                value: <code className="break-all text-xs">{scan.sha256}</code>,
                                copy: scan.sha256,
                              },
                              {
                                label: 'Application',
                                value: scan.application_name ?? 'Not identified',
                              },
                              {
                                label: 'Package',
                                value: (
                                  <code className="break-all text-xs">
                                    {scan.package_name ?? 'Not identified'}
                                  </code>
                                ),
                              },
                              {
                                label: 'Version',
                                value: `${scan.version_name ?? 'unknown'}${
                                  scan.version_code !== null ? ` (${scan.version_code})` : ''
                                }`,
                              },
                              { label: 'Status', value: <StatusBadge status={scan.status} /> },
                              { label: 'Uploaded', value: formatDateTime(scan.created_at) },
                              { label: 'Last updated', value: formatDateTime(scan.updated_at) },
                            ] as { label: string; value: ReactNode; copy?: string }[]
                          ).map((entry) => (
                            <div
                              key={entry.label}
                              className="grid gap-1 px-4 py-3 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-4 sm:px-5"
                            >
                              <dt className="text-xs text-muted-foreground sm:text-[13px]">
                                {entry.label}
                              </dt>
                              <dd className="flex min-w-0 items-start gap-1.5 break-words text-foreground">
                                <span className="min-w-0 flex-1">{entry.value}</span>
                                {entry.copy ? (
                                  <CopyButton
                                    value={entry.copy}
                                    label={entry.label.toLowerCase()}
                                  />
                                ) : null}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </section>
                    </div>
                  ) : null}
                </>
              ) : null}

              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Findings are indicators with confidence levels. Verify important items manually
                  before acting on them.
                </span>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
