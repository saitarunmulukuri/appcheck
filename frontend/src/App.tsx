import { useCallback, useEffect, useRef, useState } from 'react'
import { lazy, Suspense } from 'react'
import { KeyRound, SearchX, WifiOff } from 'lucide-react'

import { AppShell, type ShellNotice } from '@/components/AppShell'
import { EmptyState, LoadingState } from '@/components/States'
import { OverviewPage } from '@/pages/OverviewPage'
import type { ApiConnectionStatus } from '@/pages/SettingsPage'
import { ApiError, errorMessage, getConfig, uploadApk } from '@/lib/api'
import { hasAndroidPickers } from '@/lib/android'
import { navigate, useRoute } from '@/lib/router'
import { documentTitle } from '@/lib/titles'

const InstalledAppsPage = lazy(() =>
  import('@/pages/InstalledAppsPage').then((module) => ({ default: module.InstalledAppsPage })),
)
const AppsPage = lazy(() =>
  import('@/pages/AppsPage').then((module) => ({ default: module.AppsPage })),
)
const EvidencePage = lazy(() =>
  import('@/pages/EvidencePage').then((module) => ({ default: module.EvidencePage })),
)
const RulesPage = lazy(() =>
  import('@/pages/RulesPage').then((module) => ({ default: module.RulesPage })),
)
const ScanDetailPage = lazy(() =>
  import('@/pages/ScanDetailPage').then((module) => ({ default: module.ScanDetailPage })),
)
const ScansPage = lazy(() =>
  import('@/pages/ScansPage').then((module) => ({ default: module.ScansPage })),
)
const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((module) => ({ default: module.SettingsPage })),
)
const TransactionDetailPage = lazy(() =>
  import('@/pages/TransactionDetailPage').then((module) => ({
    default: module.TransactionDetailPage,
  })),
)
const UploadPage = lazy(() =>
  import('@/pages/UploadPage').then((module) => ({ default: module.UploadPage })),
)

const ReportPage = lazy(() =>
  import('@/pages/ReportPage').then((module) => ({ default: module.ReportPage })),
)
const EvidenceReportPage = lazy(() =>
  import('@/pages/EvidenceReportPage').then((module) => ({ default: module.EvidenceReportPage })),
)

type ScopedNotice = ShellNotice & { path?: string }

export default function App() {
  const route = useRoute()
  const [apiStatus, setApiStatus] = useState<ApiConnectionStatus>('checking')
  const [maxBytes, setMaxBytes] = useState<number | null>(null)
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [uploadError, setUploadError] = useState('')
  const [notice, setNotice] = useState<ScopedNotice | null>(null)
  const lastEvidenceIdRef = useRef<string | null>(null)

  const checkConfig = useCallback(async () => {
    setApiStatus('checking')
    try {
      const config = await getConfig()
      setMaxBytes(config.max_apk_size_bytes)
      setApiStatus('ok')
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setApiStatus('unauthorized')
      } else {
        setApiStatus('unavailable')
      }
    }
  }, [])

  useEffect(() => {
    void checkConfig()
  }, [checkConfig])

  useEffect(() => {
    document.title = documentTitle(route)
  }, [route])

  const onUpload = useCallback(async (file: File): Promise<boolean> => {
    setUploading(true)
    setProgress(0)
    setUploadError('')
    setNotice(null)
    try {
      const scan = await uploadApk(file, (percent) => setProgress(percent))
      const target = `/scans/${scan.scan_id}`
      navigate(target)
      setNotice({
        kind: 'success',
        path: target,
        message:
          scan.status === 'Completed'
            ? `Uploaded "${file.name}". The scan finished and results are shown below.`
            : `Uploaded "${file.name}". The scan is ${scan.status.toLowerCase()} and this page updates automatically.`,
      })
      return true
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const detail =
          err.detail && typeof err.detail === 'object'
            ? (err.detail as { scan_id?: unknown })
            : null
        const existingId = detail && typeof detail.scan_id === 'string' ? detail.scan_id : null
        if (existingId) {
          const target = `/scans/${existingId}`
          navigate(target)
          setNotice({
            kind: 'info',
            path: target,
            message: 'This APK was already uploaded. Showing the existing scan instead.',
          })
          return true
        }
        setUploadError('This APK was already uploaded. Open it from scan history.')
        return false
      }
      if (err instanceof ApiError && err.status === 401) {
        setApiStatus('unauthorized')
        return false
      }
      if (err instanceof ApiError && err.status === 503) {
        setUploadError(
          /scanner/i.test(err.message)
            ? 'The APK scanner is unavailable right now, so the scan could not start. Check the system status in Settings and try again.'
            : 'The scan queue is unavailable right now, so the APK could not be queued. Try again shortly.',
        )
        return false
      }
      setUploadError(errorMessage(err, 'Upload failed. Try again.'))
      return false
    } finally {
      setUploading(false)
      setProgress(null)
    }
  }, [])

  const first = route.segments[0] ?? ''
  const isSettings = first === 'settings'

  const visibleNotice =
    notice && (!notice.path || notice.path === route.path)
      ? { kind: notice.kind, message: notice.message }
      : null

  const navigateEvidence = useCallback((id: string | null) => {
    navigate(id ? `/evidence/${encodeURIComponent(id)}` : '/evidence')
  }, [])

  const openTransaction = useCallback((transactionId: number) => {
    navigate(`/transactions/${transactionId}`)
  }, [])

  function renderRoute() {
    if (route.path === '/') {
      return <OverviewPage />
    }
    if (route.path === '/upload') {
      return (
        <UploadPage
          maxBytes={maxBytes}
          connection={apiStatus}
          onRetry={() => void checkConfig()}
          uploading={uploading}
          progress={progress}
          error={uploadError}
          onUpload={onUpload}
        />
      )
    }
    if (route.path === '/scans') {
      return <ScansPage />
    }
    if (route.path === '/apps') {
      return <AppsPage uploading={uploading} onUpload={onUpload} />
    }
    if (route.path === '/installed-apps') {
      return <InstalledAppsPage canScan={apiStatus === 'ok' && !uploading} />
    }
    if (route.path === '/rules') {
      return <RulesPage />
    }

    if (first === 'scans' && route.segments.length === 2 && route.segments[1]) {
      return <ScanDetailPage key={route.segments[1]} scanId={route.segments[1]} />
    }
    if (first === 'scans' && route.segments.length === 3 && route.segments[2] === 'report') {
      const scanId = route.segments[1]
      return (
        <Suspense fallback={<LoadingState label="Loading report..." />}>
          <ReportPage key={scanId} scanId={scanId} onBack={() => navigate(`/scans/${scanId}`)} />
        </Suspense>
      )
    }

    if (route.path === '/evidence') {
      return (
        <EvidencePage onSelectEvidence={navigateEvidence} onOpenTransaction={openTransaction} />
      )
    }
    if (first === 'evidence' && route.segments.length === 2 && route.segments[1]) {
      return (
        <EvidencePage
          evidenceId={route.segments[1]}
          onSelectEvidence={navigateEvidence}
          onOpenTransaction={openTransaction}
        />
      )
    }
    if (first === 'evidence' && route.segments.length === 3 && route.segments[2] === 'report') {
      return (
        <Suspense fallback={<LoadingState label="Loading forensic report..." />}>
          <EvidenceReportPage key={route.segments[1]} evidenceId={route.segments[1]} />
        </Suspense>
      )
    }

    if (first === 'transactions' && route.segments.length === 2 && route.segments[1]) {
      const raw = route.segments[1]
      const transactionId = /^\d+$/.test(raw) ? Number(raw) : NaN
      if (!Number.isSafeInteger(transactionId) || transactionId <= 0) {
        return (
          <EmptyState
            headingLevel={1}
            icon={<SearchX className="h-5 w-5" aria-hidden="true" />}
            title="Transaction not found"
            description="The transaction link is not valid. Return to the evidence list and open a transaction again."
            action={
              <a href="#/evidence" className="btn btn-secondary btn-sm">
                Back to transaction evidence
              </a>
            }
          />
        )
      }
      return (
        <TransactionDetailPage
          key={transactionId}
          transactionId={transactionId}
          onEvidenceLoaded={(id) => {
            lastEvidenceIdRef.current = id
          }}
          onBack={() =>
            navigate(
              lastEvidenceIdRef.current
                ? `/evidence/${encodeURIComponent(lastEvidenceIdRef.current)}`
                : '/evidence',
            )
          }
        />
      )
    }

    return (
      <EmptyState
        headingLevel={1}
        icon={<SearchX className="h-5 w-5" aria-hidden="true" />}
        title="Page not found"
        description="The page you asked for does not exist. Use the navigation to continue."
        action={
          <a href="#/" className="btn btn-secondary btn-sm">
            Back to overview
          </a>
        }
      />
    )
  }

  function renderContent() {
    if (isSettings) {
      return (
        <SettingsPage
          apiStatus={apiStatus}
          maxApkBytes={maxBytes}
          onRefreshStatus={() => void checkConfig()}
          onKeySaved={() => void checkConfig()}
        />
      )
    }

    if (route.path === '/installed-apps' || (route.path === '/upload' && hasAndroidPickers()))
      return renderRoute()

    if (apiStatus === 'checking') {
      return <LoadingState label="Connecting to the PayShield API..." />
    }

    if (apiStatus === 'unauthorized') {
      return (
        <EmptyState
          headingLevel={1}
          icon={<KeyRound className="h-5 w-5" aria-hidden="true" />}
          title="API key required"
          description="The PayShield API rejected the request because the API key is missing or invalid. Enter the shared key in Settings to continue."
          action={
            <a href="#/settings" className="btn btn-primary btn-sm">
              Open settings
            </a>
          }
        />
      )
    }

    if (apiStatus === 'unavailable') {
      return (
        <EmptyState
          headingLevel={1}
          icon={<WifiOff className="h-5 w-5" aria-hidden="true" />}
          title="Cannot reach the PayShield API"
          description="Check your connection and that the backend service is running, then try again."
          action={
            <button
              type="button"
              onClick={() => void checkConfig()}
              className="btn btn-primary btn-sm"
            >
              Retry
            </button>
          }
        />
      )
    }

    return renderRoute()
  }

  return (
    <AppShell path={route.path} notice={visibleNotice} onDismissNotice={() => setNotice(null)}>
      <Suspense fallback={<LoadingState label="Loading page..." />}>{renderContent()}</Suspense>
    </AppShell>
  )
}
