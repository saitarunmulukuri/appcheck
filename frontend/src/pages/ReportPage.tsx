import { openPrintDialog } from '@/lib/android'
import { Plan } from '@/components/Plan'
import { Assistant } from '@/components/Assistant'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, CheckCircle2, FileText, Printer, ShieldAlert, ShieldCheck } from 'lucide-react'

import { EngineStatusGrid } from '@/components/EngineStatusGrid'
import { PermissionsPanel } from '@/components/PermissionsPanel'
import { LoadingState } from '@/components/States'
import { SEVERITIES, SeverityChip } from '@/components/SeverityChip'
import {
  type Finding,
  type Scan,
  type ScanEngine,
  type ScanPermissionsResponse,
  type SecurityAssessment,
  type SecurityRuleResult,
  type Summary,
  errorMessage,
  getAllFindings,
  getAssessment,
  getScan,
  getScanEngines,
  getScanPermissions,
  getSummary,
  isAnalyzableStatus,
} from '@/lib/api'
import { formatBytes, formatDateTime, pluralize } from '@/lib/format'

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

const CATEGORY_AREAS: { title: string; categories: string[]; empty: string }[] = [
  {
    title: 'Permission analysis',
    categories: ['permission'],
    empty: 'No permission findings were reported by the static checks.',
  },
  {
    title: 'Network and platform security observations',
    categories: ['certificate', 'manifest'],
    empty: 'No certificate or manifest findings were reported by the static checks.',
  },
  {
    title: 'Data security observations',
    categories: ['secrets', 'code'],
    empty: 'No code or secret findings were reported by the static checks.',
  },
  {
    title: 'Trackers and third-party components',
    categories: ['trackers'],
    empty: 'No tracker findings were reported by the static checks.',
  },
]

function humanize(value: string): string {
  const spaced = value.replace(/_/g, ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

function groupBySeverity(findings: Finding[]): Record<string, Finding[]> {
  const groups: Record<string, Finding[]> = {}
  for (const level of SEVERITIES) {
    groups[level] = []
  }
  for (const finding of findings) {
    const key = SEVERITIES.includes(finding.severity as (typeof SEVERITIES)[number])
      ? finding.severity
      : 'Info'
    groups[key].push(finding)
  }
  return groups
}

function riskRuleLabel(level: string): string {
  if (level === 'High') {
    return 'Any Critical finding or three or more High findings were reported.'
  }
  if (level === 'Medium') {
    return 'At least one High finding or five or more Medium findings were reported.'
  }
  return 'No High or Critical findings and fewer than five Medium findings were reported.'
}

interface ReportPageProps {
  scanId: string
  onBack: () => void
}

export function ReportPage({ scanId, onBack }: ReportPageProps) {
  const [scan, setScan] = useState<Scan | null>(null)
  const [summary, setSummary] = useState<Summary | null>(null)
  const [assessment, setAssessment] = useState<SecurityAssessment | null>(null)
  const [findings, setFindings] = useState<Finding[]>([])
  const [engines, setEngines] = useState<ScanEngine[]>([])
  const [permissionsData, setPermissionsData] = useState<ScanPermissionsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    setScan(null)
    setSummary(null)
    setAssessment(null)
    setFindings([])
    setEngines([])
    setPermissionsData(null)
    try {
      const scanData = await getScan(scanId)
      setScan(scanData)
      if (!isAnalyzableStatus(scanData.status)) {
        return
      }
      const [summaryData, assessmentData, findingData, enginesData, permsData] = await Promise.all([
        getSummary(scanId),
        getAssessment(scanId),
        getAllFindings(scanId),
        getScanEngines(scanId).catch(() => null),
        getScanPermissions(scanId).catch(() => null),
      ])
      setSummary(summaryData)
      setAssessment(assessmentData)
      setFindings(findingData.items)
      setEngines(enginesData?.engines ?? [])
      setPermissionsData(permsData)
    } catch (err) {
      setError(errorMessage(err, 'Could not load the report.'))
    } finally {
      setLoading(false)
    }
  }, [scanId])

  useEffect(() => {
    void load()
  }, [load])

  const grouped = useMemo(() => groupBySeverity(findings), [findings])
  const totalFindings = findings.length

  const counts = useMemo(() => {
    const source = summary?.severity_counts ?? scan?.severity_counts ?? {}
    return Object.fromEntries(SEVERITIES.map((level) => [level, source[level] ?? 0])) as Record<
      string,
      number
    >
  }, [summary, scan])

  const triggeredRules = assessment
    ? assessment.rules.filter((rule) => rule.status === 'triggered')
    : []
  const manualRules = assessment
    ? assessment.rules.filter((rule) => rule.status === 'manual_review')
    : []
  const notObservedRules = assessment
    ? assessment.rules.filter((rule) => rule.status === 'not_observed')
    : []
  const topFindings = findings.filter(
    (finding) => finding.severity === 'Critical' || finding.severity === 'High',
  )

  const handlePrint = () => {
    openPrintDialog()
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="print:hidden">
          <button type="button" onClick={onBack} className="btn btn-secondary btn-sm">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to scan
          </button>
        </div>
        <LoadingState label="Loading report..." />
      </div>
    )
  }

  if (error || !scan) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2 print:hidden">
          <button type="button" onClick={onBack} className="btn btn-secondary btn-sm">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to scan
          </button>
          <button type="button" onClick={() => void load()} className="btn btn-secondary btn-sm">
            Try again
          </button>
        </div>
        <div
          role="alert"
          className="rounded-md border border-foreground/60 bg-secondary px-4 py-3.5 text-sm text-foreground"
        >
          {error || 'Scan not found.'}
        </div>
      </div>
    )
  }

  if (!isAnalyzableStatus(scan.status) || !summary) {
    return (
      <div className="space-y-4">
        <div className="print:hidden">
          <button type="button" onClick={onBack} className="btn btn-secondary btn-sm">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to scan
          </button>
        </div>
        <section className="card p-5 sm:p-6">
          <h1 className="card-title">Report not available</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {scan.status === 'Failed'
              ? 'This scan failed, so no report was produced. Upload the APK again to retry.'
              : `This scan is ${scan.status.toLowerCase()}. A report becomes available once the scan has completed.`}
          </p>
        </section>
      </div>
    )
  }

  const generatedAt = new Date()

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-2 print:hidden">
        <button type="button" onClick={onBack} className="btn btn-secondary btn-sm">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to scan
        </button>
        <button type="button" onClick={handlePrint} className="btn btn-primary btn-sm">
          <Printer className="h-4 w-4" aria-hidden="true" />
          Print / Save as PDF
        </button>
      </div>

      <article className="mx-auto max-w-4xl rounded-lg border border-border bg-card text-foreground print:max-w-none print:rounded-none print:border-0 print:shadow-none">
        {/* Cover */}
        <header className="border-b border-border px-5 py-6 sm:px-8 sm:py-8 print:break-inside-avoid print:px-0 print:pt-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center bg-black text-white">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold leading-tight text-foreground">AppCheck</p>
                <p className="text-[11px] leading-4 text-muted-foreground">
                  Mobile Application Security &amp; Inspection Tool
                </p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Generated {formatDateTime(generatedAt.toISOString())}
            </p>
          </div>

          <p className="mt-6 section-label">APK Security Assessment Report</p>
          <h1 className="mt-1.5 break-words text-2xl font-semibold tracking-tight text-foreground sm:text-[1.75rem] sm:leading-9">
            {scan.application_name ?? scan.filename}
          </h1>
          <p className="mt-1.5 break-words text-sm text-muted-foreground">
            {[scan.package_name, scan.filename].filter(Boolean).join(' · ')}
          </p>

          <div className="mt-5 rounded-md border border-foreground/40 bg-secondary px-4 py-3 text-[13px] leading-relaxed text-foreground print:break-inside-avoid">
            <p className="font-medium">Indicative results. Static analysis only.</p>
            <p className="mt-0.5">
              Automated static analysis reports indicators with confidence levels. It does not
              execute the application, does not observe runtime behaviour and cannot prove that an
              application is secure.
            </p>
          </div>
        </header>

        <div className="space-y-8 px-5 py-6 sm:px-8 sm:py-8 print:px-0">
          {/* 1. Application information */}
          <section aria-labelledby="report-app">
            <h2 id="report-app" className="text-base font-semibold text-foreground">
              1. Application information
            </h2>
            <dl className="mt-3 grid gap-x-6 gap-y-3.5 rounded-md border border-border p-4 sm:grid-cols-2 print:break-inside-avoid">
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Application</dt>
                <dd className="mt-0.5 break-words text-sm font-medium text-foreground">
                  {scan.application_name ?? 'Not identified'}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Package name</dt>
                <dd className="mt-0.5 break-all font-mono text-xs text-foreground">
                  {scan.package_name ?? 'Not identified'}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Version</dt>
                <dd className="mt-0.5 break-words text-sm text-foreground">
                  {scan.version_name ?? 'unknown'}
                  {scan.version_code !== null ? ` (${scan.version_code})` : ''}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">File</dt>
                <dd className="mt-0.5 break-words text-sm text-foreground">{scan.filename}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">File size</dt>
                <dd className="mt-0.5 text-sm text-foreground">{formatBytes(scan.size_bytes)}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Scan date</dt>
                <dd className="mt-0.5 text-sm text-foreground">
                  {formatDateTime(scan.created_at)}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Scan status</dt>
                <dd className="mt-0.5 text-sm text-foreground">{scan.status}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Scan ID</dt>
                <dd className="mt-0.5 break-all font-mono text-xs text-foreground">
                  {scan.scan_id}
                </dd>
              </div>
              <div className="min-w-0 sm:col-span-2">
                <dt className="text-xs text-muted-foreground">APK SHA-256</dt>
                <dd className="mt-0.5 break-all font-mono text-xs text-foreground">
                  {scan.sha256}
                </dd>
              </div>
            </dl>
          </section>

          {/* 2. Methodology & engines */}
          <section aria-labelledby="report-methodology">
            <h2 id="report-methodology" className="text-base font-semibold text-foreground">
              2. Scan methodology and analysis engines
            </h2>
            <div className="mt-3 space-y-2.5 text-sm leading-relaxed text-muted-foreground print:break-inside-avoid">
              <p>
                The APK was uploaded to the AppCheck backend, SHA-256 hashed, validated, and
                inspected statically using MobSF, Androguard, and Quark Engine. AppCheck never
                installs or executes uploaded APKs.
              </p>
              <p>
                Findings across engines are normalised into a unified schema, deduplicated without
                inflating severity, correlated on shared code or component evidence, and combined
                into a deterministic security score.
              </p>
            </div>
            {engines.length > 0 ? (
              <div className="mt-4">
                <EngineStatusGrid
                  engines={engines}
                  scanCompleteness={summary.scan_completeness ?? scan.scan_completeness}
                />
              </div>
            ) : null}
          </section>

          {/* 3. Executive summary / indicative risk */}
          <section aria-labelledby="report-summary">
            <h2 id="report-summary" className="text-base font-semibold text-foreground">
              3. Executive summary
            </h2>
            <div className="mt-3 rounded-md border border-border p-4 print:break-inside-avoid">
              <div className="flex flex-wrap items-center gap-3">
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
                    ? `Partial assessment (${summary.completed_engines ?? 0}/${summary.total_engines ?? 3} engines)`
                    : 'Indicative risk level'}
                </span>
                <span className="text-xs text-muted-foreground">
                  · {totalFindings} {pluralize(totalFindings, 'finding')} reported
                </span>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-foreground">
                {riskRuleLabel(summary.risk_level)} A Low label means no high-severity indicators
                were reported; it does not prove the app is secure.
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Rule: High if any Critical finding or 3+ High; Medium if any High finding or 5+
                Medium; Low otherwise.
              </p>

              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
                {SEVERITIES.map((level) => (
                  <div
                    key={level}
                    className="rounded-md border border-border bg-secondary/30 px-3 py-2"
                  >
                    <p className="text-[11px] font-medium text-muted-foreground">{level}</p>
                    <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
                      {counts[level] ?? 0}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-4 grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
                <div>
                  <p className="section-label">Security-rule assessment</p>
                  <p className="mt-1 text-sm text-foreground">
                    {triggeredRules.length} triggered · {notObservedRules.length} not observed ·{' '}
                    {manualRules.length} manual review
                  </p>
                </div>
                <div>
                  <p className="section-label">Highest-severity indicators</p>
                  {topFindings.length === 0 ? (
                    <p className="mt-1 text-sm text-muted-foreground">
                      No Critical or High findings were reported.
                    </p>
                  ) : (
                    <ul className="mt-1 space-y-1 text-sm text-foreground">
                      {topFindings.slice(0, 5).map((finding) => (
                        <li key={finding.id} className="break-words">
                          {finding.title}
                        </li>
                      ))}
                      {topFindings.length > 5 ? (
                        <li className="text-xs text-muted-foreground">
                          and {topFindings.length - 5} more in section 4
                        </li>
                      ) : null}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* 4. Findings */}
          <Plan findings={findings} print />
          <Assistant scanId={scanId} />
          <section aria-labelledby="report-findings">
            <h2 id="report-findings" className="text-base font-semibold text-foreground">
              4. Findings overview and details
            </h2>

            {totalFindings === 0 ? (
              <div className="mt-3 flex items-start gap-3 rounded-md border border-border p-4 print:break-inside-avoid">
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0 text-foreground"
                  aria-hidden="true"
                />
                <p className="text-sm leading-relaxed text-muted-foreground">
                  No findings were reported for this scan. That is not proof the application is
                  secure: static analysis cannot observe runtime behaviour.
                </p>
              </div>
            ) : (
              <div className="mt-3 space-y-6">
                {SEVERITIES.map((level) => {
                  const rows = grouped[level] ?? []
                  if (rows.length === 0) {
                    return null
                  }
                  return (
                    <div key={level} className="space-y-3">
                      <div className="flex items-center gap-2 border-b border-border pb-2">
                        <SeverityChip severity={level} />
                        <h3 className="text-sm font-semibold text-foreground">
                          {level} findings{' '}
                          <span className="font-normal text-muted-foreground">({rows.length})</span>
                        </h3>
                      </div>
                      <ul className="space-y-4">
                        {rows.map((finding, index) => (
                          <li
                            key={finding.id}
                            className="rounded-md border border-border p-4 print:break-inside-avoid"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <h4 className="min-w-0 break-words text-sm font-semibold text-foreground">
                                {level} {index + 1}: {finding.title}
                              </h4>
                              <span className="text-xs text-muted-foreground">
                                {finding.confidence} confidence
                              </span>
                            </div>

                            <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                              <div className="flex gap-1">
                                <dt>Category:</dt>
                                <dd className="text-foreground">{humanize(finding.category)}</dd>
                              </div>
                              <div className="flex gap-1">
                                <dt>MASVS:</dt>
                                <dd className="break-all font-mono text-foreground">
                                  {finding.masvs_category ?? 'not mapped'}
                                </dd>
                              </div>
                              <div className="flex gap-1">
                                <dt>Verification:</dt>
                                <dd className="text-foreground">
                                  {humanize(finding.verification_status)}
                                </dd>
                              </div>
                              {finding.file_path ? (
                                <div className="flex min-w-0 gap-1">
                                  <dt>Location:</dt>
                                  <dd className="break-all font-mono text-foreground">
                                    {finding.file_path}
                                  </dd>
                                </div>
                              ) : null}
                            </dl>

                            {finding.description ? (
                              <p className="mt-2.5 break-words text-sm leading-relaxed text-foreground">
                                {finding.description}
                              </p>
                            ) : null}

                            {finding.evidence ? (
                              <div className="mt-2.5">
                                <p className="section-label">Technical evidence</p>
                                <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-md border border-border bg-secondary/50 px-3 py-2 font-mono text-[11px] leading-relaxed text-foreground print:max-h-none">
                                  {finding.evidence}
                                </pre>
                              </div>
                            ) : null}

                            {finding.recommendation ? (
                              <p className="mt-2.5 break-words text-[13px] leading-relaxed text-foreground">
                                <span className="font-semibold">Recommended fix:</span>{' '}
                                {finding.recommendation}
                              </p>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* 5. Area observations */}
          <section aria-labelledby="report-areas">
            <h2 id="report-areas" className="text-base font-semibold text-foreground">
              5. Area observations
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Findings grouped by static-check area. An area with no findings is not evidence that
              the related control is present.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {CATEGORY_AREAS.map((area) => {
                const rows = findings.filter((finding) =>
                  area.categories.includes(finding.category.toLowerCase()),
                )
                return (
                  <div
                    key={area.title}
                    className="min-w-0 rounded-md border border-border p-4 print:break-inside-avoid"
                  >
                    <h3 className="text-sm font-semibold text-foreground">{area.title}</h3>
                    {rows.length === 0 ? (
                      <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                        {area.empty}
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-1.5">
                        {rows.map((finding) => (
                          <li
                            key={finding.id}
                            className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]"
                          >
                            <SeverityChip severity={finding.severity} />
                            <span className="min-w-0 break-words text-foreground">
                              {finding.title}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )
              })}
            </div>
            {permissionsData && permissionsData.items.length > 0 ? (
              <div className="mt-5">
                <PermissionsPanel permissions={permissionsData.items} note={permissionsData.note} />
              </div>
            ) : null}
          </section>

          {/* 6. Security rules & MASVS */}
          <section aria-labelledby="report-rules">
            <h2 id="report-rules" className="text-base font-semibold text-foreground">
              6. Security-rule assessment and OWASP MASVS mapping
            </h2>
            {assessment ? (
              <div className="mt-3 space-y-4">
                <div className="overflow-x-auto rounded-md border border-border print:overflow-visible">
                  <table className="w-full min-w-[560px] border-collapse text-left text-[13px] print:min-w-0">
                    <thead>
                      <tr className="border-b border-border bg-secondary/40 text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
                        <th scope="col" className="px-3 py-2.5 font-semibold">
                          Security rule
                        </th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">
                          MASVS
                        </th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">
                          Scanner support
                        </th>
                        <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {assessment.rules.map((rule: SecurityRuleResult) => (
                        <tr key={rule.id} className="border-b border-border last:border-b-0">
                          <td className="px-3 py-2.5 align-top">
                            <p className="font-medium text-foreground">{rule.title}</p>
                            <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                              {rule.id}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 align-top font-mono text-xs text-muted-foreground">
                            {rule.masvs}
                          </td>
                          <td className="px-3 py-2.5 align-top text-xs text-muted-foreground">
                            {supportLabels[rule.support] ?? rule.support}
                          </td>
                          <td className="px-3 py-2.5 text-right align-top">
                            <span
                              className={`badge ${
                                ruleStatusStyles[rule.status] ??
                                'border-border bg-transparent text-muted-foreground'
                              }`}
                            >
                              {ruleStatusLabels[rule.status] ?? rule.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  “Not observed” means no matching finding was reported by the scanner, not that the
                  control exists. Rules marked manual review need a person to check them.
                </p>

                <div className="print:break-inside-avoid">
                  <h3 className="text-sm font-semibold text-foreground">MASVS coverage</h3>
                  {Object.keys(assessment.masvs_coverage).length === 0 ? (
                    <p className="mt-1.5 text-[13px] text-muted-foreground">
                      No findings were mapped to a MASVS category.
                    </p>
                  ) : (
                    <dl className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {Object.entries(assessment.masvs_coverage).map(([category, count]) => (
                        <div
                          key={category}
                          className="flex items-center justify-between gap-3 rounded-md border border-border bg-secondary/30 px-3 py-2"
                        >
                          <dt className="break-all font-mono text-xs text-foreground">
                            {category}
                          </dt>
                          <dd className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                            {count}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                The security-rule assessment is not available for this scan.
              </p>
            )}
          </section>

          {/* 7. Limitations */}
          <section aria-labelledby="report-limitations">
            <h2 id="report-limitations" className="text-base font-semibold text-foreground">
              7. Assessment limitations
            </h2>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground print:break-inside-avoid">
              <li>Static analysis only; runtime behaviour is not observed.</li>
              <li>
                Automated analysis does not guarantee that an application is secure, and findings
                are indicators with confidence levels rather than proof of a breach.
              </li>
              <li>
                Some checks (reputation, tracker intelligence) may be unavailable because the
                scanner has no internet access.
              </li>
              <li>Secrets and tracker findings need manual verification.</li>
              <li>
                The accuracy of this report depends on the scanner version deployed by the backend
                and on the completeness of its static rules.
              </li>
            </ul>
          </section>

          {/* 8. Final observations */}
          <section aria-labelledby="report-observations">
            <h2 id="report-observations" className="text-base font-semibold text-foreground">
              8. Final observations
            </h2>
            <div className="mt-3 rounded-md border border-border p-4 print:break-inside-avoid">
              <div className="flex items-start gap-3">
                <ShieldAlert
                  className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-2 text-sm leading-relaxed text-foreground">
                  <p>
                    The indicative risk level for this scan is{' '}
                    <span className="font-semibold">{summary.risk_level}</span>, based on{' '}
                    {totalFindings} reported {pluralize(totalFindings, 'finding')} (
                    {counts.Critical ?? 0} Critical, {counts.High ?? 0} High, {counts.Medium ?? 0}{' '}
                    Medium, {counts.Low ?? 0} Low, {counts.Info ?? 0} Info).
                  </p>
                  <p>
                    {triggeredRules.length > 0
                      ? `${triggeredRules.length} security ${pluralize(
                          triggeredRules.length,
                          'rule was',
                          'rules were',
                        )} triggered by reported findings.`
                      : 'No security rules were triggered by reported findings.'}{' '}
                    {manualRules.length > 0
                      ? `${manualRules.length} ${pluralize(
                          manualRules.length,
                          'rule needs',
                          'rules need',
                        )} manual review.`
                      : ''}
                  </p>
                  <p>
                    Verify important items manually before acting on them. Treat the results as
                    review prompts, not as a security verdict.
                  </p>
                </div>
              </div>
            </div>
          </section>

          <footer className="border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
            <div className="flex items-center gap-2">
              <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                AppCheck report for {scan.filename} · Scan {scan.scan_id}
              </span>
            </div>
            <p className="mt-1">Indicative results. Static analysis only.</p>
          </footer>
        </div>
      </article>
    </div>
  )
}
