import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Settings } from 'lucide-react'
import {
  ApiError,
  getAllFindings,
  getScan,
  getScanEngines,
  getSummary,
  isAnalyzableStatus,
  isTerminal,
  uploadApk,
  type Finding,
  type ScanEngine,
  type Summary,
} from '@/lib/api'
import { chooseAndroidApk, hasAndroidPickers, stageInstalledAppInfo } from '@/lib/android'
import { navigate } from '@/lib/router'
import { ScoreSpeedometer } from '@/components/ScoreSpeedometer'
import { describeFinding } from '@/lib/plainFindings'
import { RiskBreakdown } from '@/components/RiskBreakdown'

const DEFAULT_ENGINES = [
  { key: 'mobsf', label: 'MobSF' },
  { key: 'androguard', label: 'Androguard' },
  { key: 'quark', label: 'Quark Engine' },
] as const

const POLL_MS = 2500
const INITIAL_FINDINGS = 5
const FINDINGS_STEP = 10

function statusLabel(status: string): string {
  switch (status) {
    case 'COMPLETED':
      return 'Completed'
    case 'RUNNING':
      return 'Running…'
    case 'PENDING':
      return 'Queued'
    case 'UNAVAILABLE':
      return 'Unavailable'
    case 'FAILED':
      return 'Failed'
    case 'SKIPPED':
      return 'Skipped'
    default:
      return status
  }
}

function engineStateClass(status?: string, active?: boolean): string {
  if (!status) return active ? 'eng-running' : 'eng-idle'
  switch (status) {
    case 'COMPLETED':
      return 'eng-ok'
    case 'RUNNING':
      return 'eng-running'
    case 'PENDING':
      return 'eng-queued'
    case 'FAILED':
      return 'eng-fail'
    case 'UNAVAILABLE':
      return 'eng-warn'
    default:
      return 'eng-idle'
  }
}

function severityClass(sev: string): string {
  const s = sev.toLowerCase()
  if (s === 'critical') return 'sev-critical'
  if (s === 'high') return 'sev-high'
  if (s === 'medium') return 'sev-medium'
  if (s === 'low') return 'sev-low'
  return 'sev-info'
}

function formatDuration(ms: number | null): string {
  if (ms === null || ms === undefined) return ''
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`
}

export interface EngineCoverageProps {
  pkg?: string
  initialScanId?: string
  onScanLinked?: (scanId: string) => void
  onScanReadyChange?: (ready: boolean) => void
  onScanData?: (payload: {
    score: number | null
    grade: string | null
    riskLevel: string | null
    counts: Record<string, number>
    findings: Finding[]
  }) => void
}

export function EngineCoverage({
  pkg,
  initialScanId,
  onScanLinked,
  onScanReadyChange,
  onScanData,
}: EngineCoverageProps = {}) {
  const onScanDataRef = useRef(onScanData)
  onScanDataRef.current = onScanData
  const [scanId, setScanId] = useState<string | null>(initialScanId ?? null)
  const [engines, setEngines] = useState<ScanEngine[]>([])
  const [summary, setSummary] = useState<Summary | null>(null)
  const [findings, setFindings] = useState<Finding[]>([])
  const [visibleCount, setVisibleCount] = useState(INITIAL_FINDINGS)
  const [scanStatus, setScanStatus] = useState<string>('')
  const [running, setRunning] = useState(false)
  const [uploadPct, setUploadPct] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [needsSettings, setNeedsSettings] = useState(false)
  const [splitNotice, setSplitNotice] = useState(false)

  const canLaunch = Boolean(pkg || hasAndroidPickers())

  const loadScanState = useCallback(
    async (id: string) => {
      const [scan, engRes] = await Promise.all([getScan(id), getScanEngines(id).catch(() => null)])
      setScanStatus(scan.status)
      const analyzable = isAnalyzableStatus(scan.status)
      onScanReadyChange?.(analyzable)
      if (engRes?.engines) {
        setEngines(engRes.engines)
      }
      if (analyzable) {
        const [sum, findRes] = await Promise.all([
          getSummary(id).catch(() => null),
          getAllFindings(id).catch(() => null),
        ])
        if (sum) setSummary(sum)
        if (findRes) setFindings(findRes.items)
        if (sum || findRes) {
          onScanDataRef.current?.({
            score: sum?.score ?? null,
            grade: sum?.grade ?? null,
            riskLevel: sum?.risk_level ?? null,
            counts: sum?.severity_counts ?? findRes?.severity_counts ?? {},
            findings: findRes?.items ?? [],
          })
        }
      }
      return scan.status
    },
    [onScanReadyChange],
  )

  useEffect(() => {
    setScanId(initialScanId ?? null)
    setVisibleCount(INITIAL_FINDINGS)
    if (!initialScanId) {
      setEngines([])
      setSummary(null)
      setFindings([])
      setScanStatus('')
      setError('')
      setNeedsSettings(false)
      onScanReadyChange?.(false)
    }
  }, [initialScanId, onScanReadyChange])

  useEffect(() => {
    if (!scanId) return
    let cancelled = false
    let timer: number | undefined

    async function poll() {
      try {
        const status = await loadScanState(scanId!)
        if (!cancelled && !isTerminal(status)) {
          setRunning(true)
          timer = window.setTimeout(() => void poll(), POLL_MS)
        } else if (!cancelled) {
          setRunning(false)
        }
      } catch (e) {
        if (!cancelled) {
          setRunning(false)
          setNeedsSettings(e instanceof ApiError && (e.status === 401 || e.status === 0))
          setError(e instanceof Error ? e.message : 'Could not reach the AppCheck API.')
        }
      }
    }

    void poll()
    return () => {
      cancelled = true
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [scanId, loadScanState])

  async function runScan(useFilePicker: boolean) {
    setError('')
    setNeedsSettings(false)
    setRunning(true)
    try {
      let file: File | null = null
      let isSplit = false
      if (!useFilePicker && pkg) {
        const staged = await stageInstalledAppInfo(pkg)
        file = staged.file
        isSplit = staged.splitApk
      } else {
        file = await chooseAndroidApk()
      }
      if (!file) {
        setRunning(false)
        return
      }
      setSplitNotice(isSplit)
      let nextId: string
      try {
        setUploadPct(0)
        const created = await uploadApk(file, (pct) => setUploadPct(pct))
        nextId = created.scan_id
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          const detail =
            err.detail && typeof err.detail === 'object'
              ? (err.detail as { scan_id?: unknown })
              : null
          if (detail && typeof detail.scan_id === 'string') {
            nextId = detail.scan_id
          } else {
            throw err
          }
        } else {
          throw err
        }
      } finally {
        setUploadPct(null)
      }
      setScanId(nextId)
      setSummary(null)
      setFindings([])
      setVisibleCount(INITIAL_FINDINGS)
      setEngines([])
      setScanStatus('Queued')
      onScanReadyChange?.(false)
      onScanLinked?.(nextId)
    } catch (e) {
      setRunning(false)
      if (e instanceof ApiError && e.status === 401) {
        setNeedsSettings(true)
        setError('API key missing or invalid. Add your key in Settings.')
      } else if (e instanceof ApiError && e.status === 0) {
        setNeedsSettings(true)
        setError(e.message)
      } else {
        setError(
          e instanceof Error
            ? e.message
            : 'Could not start the 3-engine scan. Check Settings and try again.',
        )
      }
    }
  }

  const engineMap = new Map(engines.map((e) => [e.engine_name, e]))
  const isPartial = scanStatus === 'Partial' || summary?.scan_completeness === 'partial'
  const completenessLabel = isPartial
    ? `Partial scan · ${summary?.completed_engines ?? 0}/${summary?.total_engines ?? 3} engines`
    : summary?.completed_engines
      ? `Complete · ${summary.completed_engines}/${summary.total_engines ?? 3} engines`
      : undefined
  const idleHeadline =
    scanStatus === 'Queued'
      ? 'Queued · Waiting for analysis worker…'
      : scanStatus && !isTerminal(scanStatus)
        ? `Scanning · ${scanStatus}`
        : scanStatus === 'Failed'
          ? 'Scan failed · Check engine errors below.'
          : 'Unscored · This local check has no engine results.'

  const shownFindings = findings.slice(0, visibleCount)
  const remaining = Math.max(0, findings.length - visibleCount)
  const nextChunk = Math.min(FINDINGS_STEP, remaining)

  // Always prefer severity_distribution (unique scored findings) so chips match the score math.
  const chipCounts = summary?.severity_distribution ?? summary?.severity_counts
  const scoredTotal = chipCounts
    ? (chipCounts.Critical ?? 0) +
      (chipCounts.High ?? 0) +
      (chipCounts.Medium ?? 0) +
      (chipCounts.Low ?? 0)
    : undefined
  const rawEngineTotal = engines.reduce((sum, eng) => sum + (eng.finding_count ?? 0), 0)

  return (
    <section className="paper coverage anim-rise">
      <div className="coverage-top">
        <h2>Risk score</h2>
        {chipCounts ? (
          <div className="sev-strip">
            {(['Critical', 'High', 'Medium', 'Low', 'Info'] as const).map((lvl) => {
              const count = chipCounts[lvl] ?? 0
              if (!count) return null
              return (
                <span key={lvl} className={`sev-badge ${severityClass(lvl)}`}>
                  {lvl[0]} {count}
                </span>
              )
            })}
          </div>
        ) : null}
      </div>

      <ScoreSpeedometer
        score={summary?.score ?? null}
        grade={summary?.grade ?? null}
        riskLevel={summary?.risk_level ?? null}
        completenessLabel={completenessLabel}
        statusText={idleHeadline}
        scoredFindingCount={scoredTotal}
        scanning={running && Boolean(scanId)}
      />

      <RiskBreakdown findings={findings} />

      {summary?.score !== null && summary?.score !== undefined ? (
        <details className="score-math">
          <summary>How this score works</summary>
          <p>
            Risk score goes from <strong>0 (safest)</strong> to <strong>100 (highest risk)</strong>:{' '}
            <code>100 × (1 − e^(−penalty / 160))</code>. Each unique finding adds severity ×
            confidence (Critical 10, High 7, Medium 4, Low 2; High 1.0×, Medium 0.75×, Low 0.4×).
            Info, Level-3-only Quark API pairs, and permissions add 0. Grades: A ≤10, B ≤25, C ≤40,
            D ≤60, F &gt;60. Risk level: High if ≥1 Critical or ≥3 High (non-Low confidence); Medium
            if ≥1 High or ≥5 Medium; Low otherwise.
          </p>
        </details>
      ) : null}

      <dl className="engine-list">
        {DEFAULT_ENGINES.map(({ key, label }) => {
          const eng = engineMap.get(key)
          const value = eng
            ? [
                statusLabel(eng.status),
                eng.finding_count > 0 ? `${eng.finding_count} found` : '',
                formatDuration(eng.duration_ms),
              ]
                .filter(Boolean)
                .join(' · ')
            : running && scanId
              ? scanStatus === 'Queued'
                ? 'Queued'
                : 'Running…'
              : 'Not run'
          const cls = engineStateClass(eng?.status, running && Boolean(scanId))
          return (
            <div key={key} className="engine-item">
              <dt>
                <span className={`eng-dot ${cls}`} aria-hidden="true" />
                {label}
              </dt>
              <dd className={cls}>{value}</dd>
            </div>
          )
        })}
      </dl>

      {engines.length > 0 && findings.length > 0 && rawEngineTotal > 0 ? (
        <p className="dedup-note">
          {rawEngineTotal === findings.length
            ? `${rawEngineTotal} engine findings · all unique.`
            : `${rawEngineTotal} raw engine matches → ${findings.length} unique findings after deduplication.`}
        </p>
      ) : null}

      {splitNotice ? (
        <p role="note" className="note-banner">
          Split app — scanned base APK (manifest &amp; DEX); native/resource splits not included.
        </p>
      ) : null}

      {engines.some((e) => e.error_message) ? (
        <div className="error-stack">
          {engines
            .filter((e) => e.error_message)
            .map((e) => (
              <p key={e.engine_name} role="note">
                <strong>{e.engine_name}:</strong> {e.error_message}
              </p>
            ))}
        </div>
      ) : null}

      {error ? (
        <div className="error-box">
          <p role="alert">{error}</p>
          {needsSettings ? (
            <button
              type="button"
              className="settings-link-btn"
              onClick={() => navigate('/settings')}
            >
              <Settings size={15} />
              Open Settings
            </button>
          ) : null}
        </div>
      ) : null}

      {canLaunch ? (
        <div className="coverage-actions">
          <button
            type="button"
            className="solid"
            disabled={running}
            onClick={() => void runScan(false)}
          >
            {uploadPct !== null
              ? `Uploading APK… ${uploadPct}%`
              : running
                ? 'Running MobSF, Androguard & Quark…'
                : 'Run 3-engine scan'}
          </button>
          <button
            type="button"
            className="outline-btn"
            disabled={running}
            onClick={() => void runScan(true)}
          >
            Choose standalone .apk
          </button>
        </div>
      ) : null}

      {findings.length > 0 ? (
        <div className="findings-block">
          <div className="findings-head">
            <strong>Findings</strong>
            <span className="findings-count">
              {shownFindings.length} of {findings.length}
            </span>
          </div>
          <div className="findings-list">
            {shownFindings.map((f, idx) => {
              const info = describeFinding(f)
              const enginesLabel = (
                f.contributing_engines?.length ? f.contributing_engines : [f.source]
              ).join(', ')
              return (
                <details
                  key={f.id}
                  className={`finding-card ${severityClass(f.severity)}-accent anim-item`}
                  style={{ animationDelay: `${Math.min(idx % FINDINGS_STEP, 8) * 35}ms` }}
                >
                  <summary>
                    <span className={`sev-badge ${severityClass(f.severity)}`}>{f.severity}</span>
                    <span className="finding-head-text">
                      <span className="finding-title">{info.title}</span>
                      <span className="finding-preview">{info.preview}</span>
                    </span>
                    <ChevronRight className="finding-caret" size={16} />
                  </summary>
                  <div className="finding-body">
                    <div className="finding-explain">
                      <span className="finding-label">What this means</span>
                      <p>{info.meaning}</p>
                    </div>
                    <div className="finding-action-box">
                      <span className="finding-label">What you can do</span>
                      <p>{info.action}</p>
                    </div>
                    {info.evidenceSummary ? (
                      <p className="finding-where">
                        <strong>Where found:</strong> {info.evidenceSummary}
                      </p>
                    ) : null}
                    <details className="tech-details">
                      <summary>
                        <span>Technical details (for developers)</span>
                        <ChevronRight className="tech-caret" size={14} />
                      </summary>
                      <div className="tech-details-body">
                        {info.originalTitle ? (
                          <p className="finding-meta">
                            <strong>Rule:</strong> {info.originalTitle}
                          </p>
                        ) : null}
                        <p className="finding-meta">
                          <strong>Found by:</strong> {enginesLabel} · {f.confidence} confidence
                          {f.category ? ` · ${f.category}` : ''}
                        </p>
                        {f.file_path ? (
                          <p className="finding-meta">
                            <strong>File:</strong> {f.file_path}
                          </p>
                        ) : null}
                        {info.technicalNote ? (
                          <p className="finding-meta">
                            <strong>Reference:</strong> {info.technicalNote}
                          </p>
                        ) : null}
                        {info.rawEvidence ? (
                          <code className="tech-code">{info.rawEvidence}</code>
                        ) : null}
                      </div>
                    </details>
                  </div>
                </details>
              )
            })}
          </div>
          {remaining > 0 || visibleCount > INITIAL_FINDINGS ? (
            <div className="findings-pager">
              {remaining > 0 ? (
                <button
                  type="button"
                  className="more-btn"
                  onClick={() => setVisibleCount((c) => Math.min(findings.length, c + FINDINGS_STEP))}
                >
                  <ChevronDown size={16} />
                  Show {nextChunk} more ({shownFindings.length} of {findings.length})
                </button>
              ) : null}
              {visibleCount > INITIAL_FINDINGS ? (
                <button
                  type="button"
                  className="less-btn"
                  onClick={() => setVisibleCount(INITIAL_FINDINGS)}
                >
                  Show less
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <p className="coverage-foot">
        Android permissions are shown separately and have no effect on severity.
      </p>
    </section>
  )
}
