import { useCallback, useEffect, useState } from 'react'
import { Settings } from 'lucide-react'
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

const DEFAULT_ENGINES = [
  { key: 'mobsf', label: 'MobSF' },
  { key: 'androguard', label: 'Androguard' },
  { key: 'quark', label: 'Quark Engine' },
] as const

const POLL_MS = 2500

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

function formatDuration(ms: number | null): string {
  if (ms === null || ms === undefined) return ''
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`
}

export interface EngineCoverageProps {
  pkg?: string
  initialScanId?: string
  onScanLinked?: (scanId: string) => void
  onScanReadyChange?: (ready: boolean) => void
}

export function EngineCoverage({
  pkg,
  initialScanId,
  onScanLinked,
  onScanReadyChange,
}: EngineCoverageProps = {}) {
  const [scanId, setScanId] = useState<string | null>(initialScanId ?? null)
  const [engines, setEngines] = useState<ScanEngine[]>([])
  const [summary, setSummary] = useState<Summary | null>(null)
  const [findings, setFindings] = useState<Finding[]>([])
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
      }
      return scan.status
    },
    [onScanReadyChange],
  )

  useEffect(() => {
    setScanId(initialScanId ?? null)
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
  const headline = summary?.grade
    ? `Grade ${summary.grade}${summary.score !== null && summary.score !== undefined ? ` · ${summary.score}/100` : ''} · ${summary.risk_level} risk`
    : scanStatus === 'Queued'
      ? 'Queued · Waiting for worker…'
      : scanStatus && !isTerminal(scanStatus)
        ? `Scanning · ${scanStatus}`
        : scanStatus === 'Failed'
          ? 'Scan failed · Check engine errors below.'
          : 'Unscored · This local check has no engine results.'

  const isPartial = scanStatus === 'Partial' || summary?.scan_completeness === 'partial'

  return (
    <section className="paper coverage">
      <h2>Security severity</h2>
      <p>
        {headline}
        {isPartial
          ? ` (Partial: ${summary?.completed_engines ?? 0}/${summary?.total_engines ?? 3})`
          : ''}
      </p>
      <dl>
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
          return (
            <div key={key}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          )
        })}
      </dl>

      {splitNotice ? (
        <p role="note" style={{ marginTop: 8, fontSize: 12 }}>
          Split app — scanned base APK (manifest &amp; DEX); native/resource splits not included.
        </p>
      ) : null}

      {engines.some((e) => e.error_message) ? (
        <div style={{ marginTop: 8, fontSize: 12 }}>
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
        <div style={{ marginTop: 8 }}>
          <p role="alert" style={{ margin: '0 0 6px', fontSize: 12 }}>
            {error}
          </p>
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
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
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
        <details style={{ marginTop: 12 }} open>
          <summary>
            <strong>Findings ({findings.length})</strong>
          </summary>
          <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {findings.slice(0, 25).map((f) => (
              <div key={f.id} className="finding-row">
                <strong>
                  [{f.severity}] {f.title}
                </strong>
                <p style={{ margin: '2px 0' }}>
                  {(f.contributing_engines?.length ? f.contributing_engines : [f.source]).join(
                    ', ',
                  )}{' '}
                  · confidence {f.confidence}
                </p>
                {f.recommendation ? <p style={{ margin: '2px 0' }}>{f.recommendation}</p> : null}
              </div>
            ))}
          </div>
        </details>
      ) : null}

      <p>Android permissions are shown separately and have no effect on severity.</p>
    </section>
  )
}
