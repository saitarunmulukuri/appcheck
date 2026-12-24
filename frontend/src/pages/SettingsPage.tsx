import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, KeyRound, Loader2, RefreshCw, Smartphone } from 'lucide-react'

import { hasAndroidPickers, switchAndroidConnection } from '@/lib/android'
import { ApiKeyCard } from '@/components/ApiKeyCard'
import { PageHeader } from '@/components/PageHeader'
import { type HealthStatus, apiEndpoint, getEngineAvailability, getHealthStatus } from '@/lib/api'
import { formatBytes } from '@/lib/format'
import { isInstalledApp } from '@/lib/platform'

export type ApiConnectionStatus = 'checking' | 'ok' | 'unauthorized' | 'unavailable'

interface SettingsPageProps {
  apiStatus: ApiConnectionStatus
  maxApkBytes: number | null
  onRefreshStatus: () => void
  onKeySaved: () => void
}

const CHECK_LABELS: Record<string, string> = {
  database: 'Database',
  redis: 'Redis queue',
  mobsf: 'MobSF scanner',
}

function statusBadgeClass(status: string): string {
  if (status === 'ok') {
    return 'border-foreground/40 bg-secondary text-foreground'
  }
  if (status === 'unavailable') {
    return 'border-foreground bg-foreground text-background'
  }
  return 'border-border bg-transparent text-muted-foreground'
}

function statusLabel(status: string): string {
  if (status === 'ok') {
    return 'Available'
  }
  if (status === 'unavailable') {
    return 'Unavailable'
  }
  return 'Unknown'
}

function ConnectionBadge({ status }: { status: ApiConnectionStatus }) {
  if (status === 'ok') {
    return (
      <span className="badge border-foreground/40 bg-secondary text-foreground">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        Connected
      </span>
    )
  }
  if (status === 'unauthorized') {
    return (
      <span className="badge border-foreground/50 bg-foreground/10 text-foreground">
        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
        Key required
      </span>
    )
  }
  if (status === 'unavailable') {
    return (
      <span className="badge border-foreground bg-foreground text-background">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        Unreachable
      </span>
    )
  }
  return (
    <span className="badge border-border bg-transparent text-muted-foreground">
      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      Checking...
    </span>
  )
}

const CONNECTION_TEXT: Record<ApiConnectionStatus, string> = {
  ok: 'The API key is accepted and the backend is responding.',
  unauthorized:
    'The backend is running but rejected the request. Enter the shared API key above and save it, then check the connection again.',
  unavailable:
    'The API did not answer. Check your connection or that the backend service is running, then try again.',
  checking: 'Contacting the AppCheck API...',
}

export function SettingsPage({
  apiStatus,
  maxApkBytes,
  onRefreshStatus,
  onKeySaved,
}: SettingsPageProps) {
  const [health, setHealth] = useState<HealthStatus | null>(null)
  const [engineStatus, setEngineStatus] = useState<Record<string, string> | null>(null)
  const [healthLoading, setHealthLoading] = useState(true)
  const [healthKey, setHealthKey] = useState(0)

  const loadHealth = useCallback(async () => {
    setHealthLoading(true)
    try {
      const [result, engines] = await Promise.all([
        getHealthStatus(),
        getEngineAvailability().catch(() => null),
      ])
      setHealth(result)
      setEngineStatus(engines?.engines ?? null)
    } catch {
      setHealth({ live: false, ready: false, checks: {} })
      setEngineStatus(null)
    } finally {
      setHealthLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadHealth()
  }, [loadHealth, healthKey])

  const checkOrder = ['database', 'redis', 'mobsf']
  const extraChecks = health
    ? Object.keys(health.checks).filter((name) => !checkOrder.includes(name))
    : []
  const checkRows: { key: string; label: string; status: string }[] = health
    ? [
        {
          key: 'api',
          label: 'API process',
          status: health.live ? 'ok' : 'unavailable',
        },
        ...[...checkOrder, ...extraChecks].map((name) => ({
          key: name,
          label: CHECK_LABELS[name] ?? name,
          status: health.checks[name] ?? 'unknown',
        })),
      ]
    : []

  const overall = !health
    ? 'unknown'
    : !health.live
      ? 'unavailable'
      : health.ready
        ? 'ready'
        : 'degraded'
  const installed = isInstalledApp()
  const android = hasAndroidPickers()
  const usb = android && window.location.hostname === '127.0.0.1'

  return (
    <div>
      <PageHeader
        title="Settings"
        description="API access, connection status, deployment limits and known limitations."
      />

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <div className="space-y-6">
          <ApiKeyCard onSaved={onKeySaved} />

          {android ? (
            <section className="card p-5 sm:p-6">
              <h2 className="card-title">Android connection</h2>
              <p className="card-description">
                {usb
                  ? 'Connected mode: local API over USB.'
                  : 'Connected mode: hosted AppCheck API.'}{' '}
                Use USB to scan with the local MobSF service.
              </p>
              <button
                type="button"
                className="btn btn-secondary btn-sm mt-3"
                onClick={() => switchAndroidConnection(!usb)}
              >
                {usb ? 'Use hosted API' : 'Use USB scanner'}
              </button>
            </section>
          ) : null}

          <section className="card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="card-title">API connection</h2>
              <ConnectionBadge status={apiStatus} />
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
              {CONNECTION_TEXT[apiStatus]}
            </p>
            <p className="mt-2 break-all font-mono text-[11px] text-muted-foreground">
              Endpoint: {apiEndpoint()}
            </p>
            <button
              type="button"
              onClick={onRefreshStatus}
              disabled={apiStatus === 'checking'}
              className="btn btn-secondary btn-sm mt-4"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${apiStatus === 'checking' ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Retry connection
            </button>
          </section>

          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-4 sm:px-5">
              <div>
                <h2 className="card-title">System status</h2>
                <p className="card-description">
                  Live checks reported by the backend readiness endpoint.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHealthKey((key) => key + 1)}
                disabled={healthLoading}
                aria-label="Refresh system status"
                className="btn btn-secondary btn-sm"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${healthLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Refresh
              </button>
            </div>
            <div className="px-4 py-4 sm:px-5">
              <ul className="divider-list">
                {checkRows.length === 0 ? (
                  <li className="py-2 text-sm text-muted-foreground">
                    Checking system components...
                  </li>
                ) : (
                  checkRows.map((row) => (
                    <li key={row.key} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="text-sm text-foreground">{row.label}</span>
                      <span className={`badge ${statusBadgeClass(row.status)}`}>
                        {row.key === 'api'
                          ? row.status === 'ok'
                            ? 'Online'
                            : 'Offline'
                          : statusLabel(row.status)}
                      </span>
                    </li>
                  ))
                )}
              </ul>
              {health && !health.live ? (
                <p className="mt-3 rounded-md border border-foreground/60 bg-secondary px-3 py-2.5 text-xs leading-relaxed text-foreground">
                  Readiness details are unavailable because the API cannot be reached.
                </p>
              ) : null}
              {health && health.live && !health.ready ? (
                <p className="mt-3 rounded-md border border-foreground/40 bg-secondary px-3 py-2.5 text-xs leading-relaxed text-foreground">
                  At least one dependency is unavailable. New APK scans need the MobSF scanner and
                  the Redis queue (unless synchronous fallback is enabled).
                </p>
              ) : null}
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                Overall readiness:{' '}
                <span className="font-medium text-foreground">
                  {overall === 'ready'
                    ? 'Ready'
                    : overall === 'degraded'
                      ? 'Degraded'
                      : overall === 'unavailable'
                        ? 'Unreachable'
                        : 'Checking'}
                </span>
                . Checks never include secrets or internal addresses.
              </p>
            </div>
          </section>
        </div>

        <div className="space-y-6">
          <section className="card overflow-hidden">
            <div className="border-b border-border px-4 py-4 sm:px-5">
              <h2 className="card-title">Static analysis engines</h2>
              <p className="card-description">Independent engines executed during each APK scan.</p>
            </div>
            <ul className="divider-list px-4 py-2 text-sm sm:px-5">
              {(
                [
                  ['mobsf', 'MobSF (REST API)'],
                  ['androguard', 'Androguard (Manifest & DEX)'],
                  ['quark', 'Quark Engine (Behaviour Rules)'],
                ] as const
              ).map(([key, label]) => {
                const status = engineStatus?.[key] ?? 'unknown'
                return (
                  <li key={key} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="text-foreground">{label}</span>
                    <span className={`badge ${statusBadgeClass(status)}`}>
                      {statusLabel(status)}
                    </span>
                  </li>
                )
              })}
            </ul>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-border px-4 py-4 sm:px-5">
              <h2 className="card-title">Limits and storage</h2>
              <p className="card-description">Public configuration for this deployment.</p>
            </div>
            <dl className="divider-list text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
                <dt className="text-muted-foreground">Maximum file size</dt>
                <dd className="font-medium text-foreground">
                  {maxApkBytes !== null ? formatBytes(maxApkBytes) : 'Loading...'}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
                <dt className="text-muted-foreground">APK uploads</dt>
                <dd className="text-foreground">Single .apk per scan</dd>
              </div>
              <div className="px-4 py-3 text-xs leading-relaxed text-muted-foreground sm:px-5">
                Uploaded APKs, scan records, normalised findings and raw reports are stored by this
                deployment. Use only authorised Android APKs.
              </div>
            </dl>
          </section>

          <section className="card p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-foreground" aria-hidden="true" />
              <h2 className="card-title">{installed ? 'Installed Android app' : 'Android app'}</h2>
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
              {installed
                ? 'You are using the installed AppCheck Android application.'
                : 'The native Android client (android-native/) bundles this UI and provides native APK and installed-app pickers over HTTPS or USB.'}
            </p>
          </section>

          <section className="card p-5 sm:p-6">
            <h2 className="card-title">Known limitations</h2>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[13px] leading-relaxed text-muted-foreground">
              <li>Static analysis only — runtime behaviour is not observed.</li>
              <li>
                Findings are automated indicators with confidence levels, not proof of a breach or a
                security guarantee.
              </li>
              <li>
                Reputation and tracker-intelligence checks need internet access from the scanner and
                may be unavailable.
              </li>
              <li>Secrets and tracker findings need manual verification.</li>
              <li>
                One shared demo API key is stored in this browser, not individual accounts. Anyone
                with the key can view or delete workspace scan data.
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  )
}
