import { useCallback, useEffect, useState } from 'react'

import { AppsList } from '@/components/AppsList'
import { ApiKeyCard } from '@/components/ApiKeyCard'
import { FindingsTable } from '@/components/FindingsTable'
import { Footer } from '@/components/Footer'
import { Header } from '@/components/Header'
import { ProgressCard } from '@/components/ProgressCard'
import { ResultsPanel } from '@/components/ResultsPanel'
import { ScansTab } from '@/components/ScansTab'
import { UploadCard } from '@/components/UploadCard'
import { ReportPage } from '@/pages/ReportPage'
import { EvidencePage } from '@/pages/EvidencePage'
import {
  type Finding,
  type Scan,
  type Summary,
  deleteScan,
  getConfig,
  getFindings,
  getScan,
  getSummary,
  isTerminal,
  listScans,
  uploadApk,
} from '@/lib/api'
import { diffFindings } from '@/lib/diff'

type Tab = 'dashboard' | 'apps' | 'evidence' | 'scans'

const ACTIVE_REFRESH_MS = 3000

export default function App() {
  const [tab, setTab] = useState<Tab>('dashboard')
  const [reportScanId, setReportScanId] = useState<string | null>(null)
  const [scans, setScans] = useState<Scan[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selected, setSelected] = useState<Scan | null>(null)
  const [summary, setSummary] = useState<Summary | null>(null)
  const [findings, setFindings] = useState<Finding[]>([])
  const [previousFindings, setPreviousFindings] = useState<Finding[] | null>(null)
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [severity, setSeverity] = useState('')
  const [maxBytes, setMaxBytes] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)

  const refreshScans = useCallback(async () => {
    try {
      const page = await listScans()
      setScans(page.items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load scans')
    }
  }, [])

  const loadFindings = useCallback(async (scanId: string, filter: string) => {
    try {
      const page = await getFindings(scanId, filter || undefined)
      setFindings(page.items)
      setCounts(page.severity_counts)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load findings')
    }
  }, [])

  const loadSelected = useCallback(
    async (scanId: string) => {
      try {
        const [latest, risk] = await Promise.all([getScan(scanId), getSummary(scanId)])
        setSelected(latest)
        setSummary(risk)
        if (isTerminal(latest.status)) {
          await loadFindings(scanId, severity)
        }
        return latest
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load the scan')
        return null
      }
    },
    [severity, loadFindings],
  )

  useEffect(() => {
    void refreshScans()
    getConfig()
      .then((config) => setMaxBytes(config.max_apk_size_bytes))
      .catch(() => setError('Could not load the API configuration'))
  }, [refreshScans])

  useEffect(() => {
    if (!selectedId) {
      return
    }
    void loadSelected(selectedId)
  }, [selectedId, loadSelected])

  useEffect(() => {
    if (!selected || isTerminal(selected.status)) {
      return
    }
    const timer = window.setInterval(() => {
      void loadSelected(selected.scan_id).then((latest) => {
        if (latest && isTerminal(latest.status)) {
          void refreshScans()
        }
      })
    }, ACTIVE_REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [selected, loadSelected, refreshScans])

  useEffect(() => {
    if (!selected || !isTerminal(selected.status)) {
      setPreviousFindings(null)
      return
    }
    const appKey = selected.package_name ?? selected.application_name ?? selected.filename
    const previous = scans
      .filter(
        (scan) =>
          (scan.package_name ?? scan.application_name ?? scan.filename) === appKey &&
          scan.scan_id !== selected.scan_id &&
          new Date(scan.created_at).getTime() < new Date(selected.created_at).getTime(),
      )
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0]
    if (!previous) {
      setPreviousFindings(null)
      return
    }
    let cancelled = false
    getFindings(previous.scan_id)
      .then((page) => {
        if (!cancelled) {
          setPreviousFindings(page.items)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPreviousFindings(null)
        }
      })
    return () => {
      cancelled = true
    }
  }, [selected, scans])

  const diff = diffFindings(findings, previousFindings)

  const onUpload = async (file: File): Promise<boolean> => {
    setUploading(true)
    setError('')
    try {
      const scan = await uploadApk(file)
      setTab('dashboard')
      setSelectedId(scan.scan_id)
      setSeverity('')
      await refreshScans()
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
      return false
    } finally {
      setUploading(false)
    }
  }

  const onSeverity = async (value: string) => {
    setSeverity(value)
    if (selectedId) {
      await loadFindings(selectedId, value)
    }
  }

  const onDeleteScan = async (scanId: string) => {
    if (!window.confirm('Remove this scan, its APK and its report?')) {
      return
    }
    try {
      await deleteScan(scanId)
      if (selectedId === scanId) {
        setSelectedId(null)
        setSelected(null)
        setSummary(null)
        setFindings([])
        setCounts({})
      }
      await refreshScans()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove the scan')
    }
  }

  const openScan = (scanId: string) => {
    setTab('dashboard')
    setSelectedId(scanId)
  }

  if (reportScanId) {
    return (
      <div className="flex min-h-screen flex-col">
        <Header />
        <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
          <ReportPage scanId={reportScanId} onBack={() => setReportScanId(null)} />
        </div>
        <Footer />
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
        <nav className="mb-6 flex gap-2 print:hidden" aria-label="Main">
          {(['dashboard', 'apps', 'evidence', 'scans'] as const).map((value) => (
            <button
              key={value}
              onClick={() => setTab(value)}
              className={`min-h-11 rounded-lg px-4 text-sm font-medium capitalize ${
                tab === value
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border bg-card'
              }`}
            >
              {value}
            </button>
          ))}
        </nav>

        {error ? (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <span className="break-words">{error}</span>
            <button
              onClick={() => setError('')}
              className="min-h-11 rounded-md border border-red-300 px-4"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {tab === 'scans' ? (
          <ScansTab
            scans={scans}
            onOpen={openScan}
            onDelete={(scanId) => void onDeleteScan(scanId)}
          />
        ) : null}

        {tab === 'apps' ? (
          <AppsList
            scans={scans}
            uploading={uploading}
            onOpen={openScan}
            onUpload={onUpload}
            onDelete={(scanId) => void onDeleteScan(scanId)}
          />
        ) : null}

        {tab === 'evidence' ? <EvidencePage /> : null}

        {tab === 'dashboard' ? (
          <div className="space-y-6">
            <UploadCard maxBytes={maxBytes} uploading={uploading} error="" onUpload={onUpload} />

            {selected ? <ProgressCard status={selected.status} /> : null}

            {selected && isTerminal(selected.status) && summary ? (
              <>
                <div className="md:hidden">
                  <ResultsPanel
                    riskLevel={summary.risk_level}
                    counts={counts}
                    findings={findings}
                    severity={severity}
                    onSeverityChange={(value) => void onSeverity(value)}
                    diff={diff}
                  />
                </div>
                <div className="hidden md:block">
                  <FindingsTable
                    findings={findings}
                    counts={counts}
                    severity={severity}
                    onSeverityChange={(value) => void onSeverity(value)}
                    onExport={() => setReportScanId(selected.scan_id)}
                    exportDisabled={false}
                    diff={diff}
                  />
                </div>
              </>
            ) : null}

            {!selected ? (
              <p className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground shadow-sm">
                No scan selected yet. Upload an APK to begin.
              </p>
            ) : null}

            <ApiKeyCard />
          </div>
        ) : null}
      </div>
      <Footer />
    </div>
  )
}
