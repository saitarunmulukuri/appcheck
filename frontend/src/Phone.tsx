import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ShieldCheck,
  Search,
  ChevronRight,
  ArrowLeft,
  ArrowUpDown,
  ArrowUpNarrowWide,
  ArrowDownWideNarrow,
  RefreshCw,
  FileBox,
  History,
  LayoutGrid,
  Camera,
  Images,
  PhoneCall,
  Users,
  Mic,
  MapPin,
  MessageSquare,
  Folder,
  Music,
  Calendar,
  Activity,
  Radio,
  Smartphone,
  Bell,
  LockKeyhole,
  Printer,
  Trash2,
  ArrowUpRight,
  ScanLine,
  X,
  Settings,
  Share2,
  Sun,
  Moon,
  KeyRound,
  Server,
  Sparkles,
} from 'lucide-react'
import {
  inspect,
  listInstalledApps,
  readPermissions,
  openPrivacy,
  openPrintDialog,
  hasAndroidPickers,
  setAndroidServerOrigin,
  switchAndroidConnection,
  type Review,
  type Snapshot,
  type InstalledApp,
} from './lib/android'
import {
  ApiError,
  getAssistantStatus,
  getHealthStatus,
  getStoredApiKey,
  storeApiKey,
  validateApiKey,
  type AssistantStatus,
  type HealthStatus,
} from './lib/api'
import { formatBytes } from './lib/format'
import { applyTheme, currentTheme, storeTheme, type Theme } from './lib/theme'
import { navigate, useRoute } from './lib/router'
import './phone.css'
import { EngineCoverage } from './Concerns'
import { Assistant } from './components/Assistant'
import { SplashScreen } from './components/SplashScreen'
import { PrivacyCockpit, ShareCardModal } from './components/ShareCardModal'
import { buildShareSummaryText, renderShareCardDataUrl } from './lib/shareCard'

const ORIGIN_PATTERN = /^(https:\/\/[a-zA-Z0-9.-]+(?::[0-9]+)?|http:\/\/127\.0\.0\.1:[0-9]+)$/

type SortMode = 'name' | 'asc' | 'desc'
type RecordItem = (Review | Snapshot) & {
  scanId?: string
  icon?: string
  lastScore?: number
  lastGrade?: string | null
  lastRisk?: string | null
}
const key = 'appcheck.device.v1'
function saved(): RecordItem[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}
const areas = [
  [
    'Photos & videos',
    Images,
    'READ_MEDIA_IMAGES READ_MEDIA_VIDEO READ_MEDIA_VISUAL_USER_SELECTED',
    'Android can limit access to selected items. A photo picker can share files without a library permission.',
  ],
  [
    'Call logs',
    PhoneCall,
    'READ_CALL_LOG WRITE_CALL_LOG',
    'Read or change call history. This does not include call audio.',
  ],
  ['Contacts', Users, 'READ_CONTACTS WRITE_CONTACTS', 'Read or change your address book.'],
  ['Camera', Camera, 'CAMERA', 'Use the camera to take pictures or record video.'],
  ['Microphone', Mic, 'RECORD_AUDIO', 'Record sound from your microphone.'],
  [
    'Location',
    MapPin,
    'ACCESS_COARSE_LOCATION ACCESS_FINE_LOCATION ACCESS_BACKGROUND_LOCATION',
    'Coarse means approximate. Fine means precise. Background location can apply when the app is closed.',
  ],
  [
    'SMS',
    MessageSquare,
    'READ_SMS SEND_SMS RECEIVE_SMS RECEIVE_MMS RECEIVE_WAP_PUSH',
    'Read, send or receive messages depending on each grant.',
  ],
  [
    'Files & storage',
    Folder,
    'READ_EXTERNAL_STORAGE WRITE_EXTERNAL_STORAGE MANAGE_EXTERNAL_STORAGE',
    'Older grants may include shared media. Check All files access in Android settings for special access.',
  ],
  ['Music & audio', Music, 'READ_MEDIA_AUDIO', 'Read audio files saved by other apps.'],
  [
    'Phone',
    Smartphone,
    'READ_PHONE_STATE READ_PHONE_NUMBERS CALL_PHONE ANSWER_PHONE_CALLS ADD_VOICEMAIL USE_SIP',
    'Read phone details or handle calls depending on the grant.',
  ],
  ['Calendar', Calendar, 'READ_CALENDAR WRITE_CALENDAR', 'View or modify calendar events.'],
  [
    'Nearby devices',
    Radio,
    'BLUETOOTH_CONNECT BLUETOOTH_SCAN BLUETOOTH_ADVERTISE NEARBY_WIFI_DEVICES UWB_RANGING',
    'Discover or connect to nearby devices.',
  ],
  [
    'Fitness & sensors',
    Activity,
    'BODY_SENSORS BODY_SENSORS_BACKGROUND ACTIVITY_RECOGNITION',
    'Recognize movement or read supported body sensors.',
  ],
  [
    'Notifications',
    Bell,
    'POST_NOTIFICATIONS',
    'Show notifications. Reading notifications requires separate special access.',
  ],
] as const
function stamp(d: RecordItem) {
  return new Date(d.time).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}
function icon(a: InstalledApp) {
  return <img className="app-icon" loading="lazy" width="44" height="44" alt="" src={a.icon} />
}
function status(d: RecordItem, keys: string) {
  if (keys.startsWith('READ_MEDIA_') && (d.mode !== 'installed' || d.sdk < 33 || d.target < 33)) {
    keys += ' READ_EXTERNAL_STORAGE'
  }
  const names = keys.split(' ').filter((k) => d.permissions.includes(k))
  const grants = names.filter((k) => d.mode === 'installed' && d.access[k])
  const state = !names.length
    ? 'No request'
    : d.mode !== 'installed'
      ? 'Requested'
      : grants.length === 1 && grants.includes('READ_MEDIA_VISUAL_USER_SELECTED')
        ? 'Selected only'
        : grants.includes('READ_EXTERNAL_STORAGE') && keys.startsWith('READ_MEDIA_')
          ? 'Storage grant'
          : grants.length
            ? grants.length < names.length
              ? 'Partial'
              : 'Granted'
            : names.includes('MANAGE_EXTERNAL_STORAGE')
              ? 'Check settings'
              : 'No grant'
  return { names, grants, state }
}
function Result({
  d,
  appIcon,
  prior,
  refresh,
  onScanLinked,
  onSaveScore,
  busy,
}: {
  d: RecordItem
  appIcon?: string
  prior?: RecordItem
  refresh: () => void
  onScanLinked: (scanId: string) => void
  onSaveScore: (score: number, grade: string | null, riskLevel: string | null) => void
  busy: boolean
}) {
  const [scanReady, setScanReady] = useState(false)
  const [scanFindings, setScanFindings] = useState<import('./lib/api').Finding[]>([])
  const [scanSummary, setScanSummary] = useState<{
    score: number | null
    grade: string | null
    riskLevel: string | null
    counts: Record<string, number>
  } | null>(null)
  const [sharePreview, setSharePreview] = useState<{
    dataUrl: string
    summaryText: string
    filename: string
  } | null>(null)
  const [sharing, setSharing] = useState(false)
  const installed = d.mode === 'installed'
  const rows = areas
    .map(([label, Icon, keys, tip]) => ({ label, Icon, tip, ...status(d, keys) }))
    .sort(
      (a, b) =>
        Number(!!b.grants.length) - Number(!!a.grants.length) ||
        Number(!!b.names.length) - Number(!!a.names.length),
    )
  const grantedAreas = rows.filter((r) => r.grants.length > 0).length

  const handleScanData = useCallback(
    (payload: {
      score: number | null
      grade: string | null
      riskLevel: string | null
      counts: Record<string, number>
      findings: import('./lib/api').Finding[]
    }) => {
      setScanFindings(payload.findings)
      setScanSummary({
        score: payload.score,
        grade: payload.grade,
        riskLevel: payload.riskLevel,
        counts: payload.counts,
      })
      if (typeof payload.score === 'number') {
        onSaveScore(payload.score, payload.grade, payload.riskLevel)
      }
    },
    [onSaveScore],
  )

  async function openShareCard() {
    if (sharing) return
    setSharing(true)
    try {
      const input = {
        appName: d.name,
        pkg: d.pkg,
        version: d.version || d.code,
        appIcon,
        score: scanSummary?.score ?? d.lastScore ?? null,
        grade: scanSummary?.grade ?? d.lastGrade ?? null,
        riskLevel: scanSummary?.riskLevel ?? d.lastRisk ?? null,
        counts: scanSummary?.counts,
        findings: scanFindings,
        grantedCount: installed ? grantedAreas : undefined,
        timestamp: d.time,
      }
      const dataUrl = await renderShareCardDataUrl(input)
      const summaryText = buildShareSummaryText(input)
      const safePkg = d.pkg.replace(/[^a-zA-Z0-9._-]/g, '_')
      setSharePreview({ dataUrl, summaryText, filename: `appcheck-${safePkg}.png` })
    } finally {
      setSharing(false)
    }
  }
  return (
    <>
      <section className="night hero-app anim-rise">
        <div className="hero-top">
          {appIcon ? (
            <img className="hero-icon" src={appIcon} alt="" width="56" height="56" />
          ) : (
            <span className="hero-icon-fallback" aria-hidden="true">
              <FileBox size={26} />
            </span>
          )}
          <div className="hero-meta">
            <small>
              {installed ? 'INSTALLED APP' : d.mode.toUpperCase() + ' APK SCAN'} · {stamp(d)}
            </small>
            <h1>{d.name}</h1>
            <p className="pkg-line">
              {d.pkg.split('.').map((part, idx, arr) => (
                <span key={idx}>
                  {part}
                  {idx < arr.length - 1 ? (
                    <>
                      .<wbr />
                    </>
                  ) : null}
                </span>
              ))}{' '}
              · {d.version || d.code}
            </p>
          </div>
        </div>
      </section>
      <EngineCoverage
        pkg={installed ? d.pkg : undefined}
        initialScanId={d.scanId}
        onScanLinked={onScanLinked}
        onScanReadyChange={setScanReady}
        onScanData={handleScanData}
      />
      <button
        type="button"
        className="outline-btn share-trigger"
        disabled={sharing}
        onClick={() => void openShareCard()}
      >
        <Share2 size={16} />
        {sharing ? 'Generating card…' : 'Share security card'}
      </button>
      {sharePreview ? (
        <ShareCardModal
          dataUrl={sharePreview.dataUrl}
          summaryText={sharePreview.summaryText}
          filename={sharePreview.filename}
          onClose={() => setSharePreview(null)}
        />
      ) : null}
      <Assistant
        variant="phone"
        scanId={d.scanId && scanReady ? d.scanId : undefined}
        permissions={d.scanId && scanReady ? undefined : d.permissions}
      />
      {installed ? (
        <>
          <p className="hint-copy">
            Permission grants show what Android allows, not whether the app used it. To check recent
            use, open Privacy and look for Privacy dashboard where available.
          </p>
          <div className="pair">
            <button onClick={() => openPrivacy(d.pkg)}>
              App settings <ArrowUpRight />
            </button>
            <button onClick={() => openPrivacy()}>
              Privacy <ArrowUpRight />
            </button>
          </div>
          <button className="solid" disabled={busy} onClick={refresh}>
            <RefreshCw /> {busy ? 'Checking…' : 'Check again'}
          </button>
        </>
      ) : (
        <p className="hint-copy">
          APK files show permission requests only. Select the installed app to check its grants.
        </p>
      )}
      {prior && (
        <section className="paper changes">
          <strong>Since {stamp(prior)}</strong>
          {installed && prior.mode === 'installed' ? (
            <>
              <p>
                New grants ·{' '}
                {d.permissions.filter((k) => d.access[k] && !prior.access[k]).join(', ') || 'None'}
              </p>
              <p>
                Grants removed ·{' '}
                {prior.permissions.filter((k) => prior.access[k] && !d.access[k]).join(', ') ||
                  'None'}
              </p>
            </>
          ) : (
            <>
              <p>
                Added ·{' '}
                {d.permissions.filter((k) => !prior.permissions.includes(k)).join(', ') || 'None'}
              </p>
              <p>
                Removed ·{' '}
                {prior.permissions.filter((k) => !d.permissions.includes(k)).join(', ') || 'None'}
              </p>
              {prior.signers?.length && d.signers?.length ? (
                <p>
                  Signer set{' '}
                  {JSON.stringify([...prior.signers].sort()) ===
                  JSON.stringify([...d.signers].sort())
                    ? 'unchanged'
                    : 'changed'}
                </p>
              ) : null}
            </>
          )}
        </section>
      )}
      <h2>Permission details</h2>
      <p className="hint-copy">
        Tap an area for the exact permissions. File pickers and special access can work without a
        listed grant.
      </p>
      <section className="paper">
        {rows.map(({ label, Icon, state, grants, names, tip }) => (
          <details key={label}>
            <summary>
              <Icon />
              <strong>{label}</strong>
              <em className={grants.length ? 'yes' : names.length ? 'maybe' : ''}>{state}</em>
              <ChevronRight />
            </summary>
            <div>
              <p>{tip}</p>
              {names.map((n) => (
                <code key={n}>
                  {n} ·{' '}
                  {installed
                    ? n === 'MANAGE_EXTERNAL_STORAGE'
                      ? 'Check special access'
                      : grants.includes(n)
                        ? 'Granted'
                        : 'No grant reported'
                    : 'Requested'}
                </code>
              ))}
              {!names.length && <p>No matching permission reported by Android.</p>}
            </div>
          </details>
        ))}
      </section>
      <section className="paper">
        <details>
          <summary>
            <FileBox />
            <strong>Package details</strong>
            <ChevronRight />
          </summary>
          <div>
            <p>
              Version {d.version} ({d.code}) · SDK {d.min} to target {d.target}
            </p>
            <p>{new Date(d.time).toLocaleString()}</p>
            {!installed && (
              <>
                <code>File SHA-256 · {d.hash}</code>
                {d.components && (
                  <p>
                    {Object.entries(d.components)
                      .map(([k, v]) => k + ' ' + v)
                      .join(' · ')}
                  </p>
                )}
                {d.signers?.map((s) => <code key={s}>Signer SHA-256 · {s}</code>)}
              </>
            )}
          </div>
        </details>
        <details>
          <summary>
            <LockKeyhole />
            <strong>All Android permissions</strong>
            <span className="count-chip">{d.permissions.length}</span>
            <ChevronRight />
          </summary>
          <div>
            {d.permissions.map((n) => (
              <code key={n}>
                {n} · {installed ? (d.access[n] ? 'Granted' : 'No grant reported') : 'Requested'}
              </code>
            ))}
          </div>
        </details>
      </section>
    </>
  )
}

function PhoneSettings({
  theme,
  onToggleTheme,
}: {
  theme: Theme
  onToggleTheme: () => void
}) {
  const [apiKeyDraft, setApiKeyDraft] = useState('')
  const [hasKey, setHasKey] = useState(() => Boolean(getStoredApiKey()))
  const [keyBusy, setKeyBusy] = useState(false)
  const [keyMsg, setKeyMsg] = useState('')
  const [keyErr, setKeyErr] = useState('')
  const [serverDraft, setServerDraft] = useState(() =>
    typeof window !== 'undefined' ? window.location.origin : '',
  )
  const [serverErr, setServerErr] = useState('')
  const [health, setHealth] = useState<HealthStatus | null>(null)
  const [aiStatus, setAiStatus] = useState<AssistantStatus | null>(null)
  const [checking, setChecking] = useState(false)

  const android = hasAndroidPickers()
  const usb = android && window.location.hostname === '127.0.0.1'

  async function refreshStatus() {
    setChecking(true)
    try {
      const [h, ai] = await Promise.all([
        getHealthStatus().catch(() => null),
        getAssistantStatus().catch(() => null),
      ])
      setHealth(h)
      setAiStatus(ai)
    } finally {
      setChecking(false)
    }
  }

  useEffect(() => {
    void refreshStatus()
  }, [])

  async function saveKey() {
    const trimmed = apiKeyDraft.trim()
    if (!trimmed) {
      setKeyErr('Paste your APPCHECK_API_KEY first.')
      return
    }
    setKeyBusy(true)
    setKeyErr('')
    setKeyMsg('')
    try {
      await validateApiKey(trimmed)
      storeApiKey(trimmed)
      setHasKey(true)
      setApiKeyDraft('')
      setKeyMsg('API key verified and saved on this phone.')
      void refreshStatus()
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setKeyErr('Server rejected this API key (401). Double-check it and try again.')
      } else {
        storeApiKey(trimmed)
        setHasKey(true)
        setApiKeyDraft('')
        setKeyMsg('Key saved locally (could not verify while server is unreachable).')
      }
    } finally {
      setKeyBusy(false)
    }
  }

  function clearKey() {
    storeApiKey('')
    setHasKey(false)
    setApiKeyDraft('')
    setKeyErr('')
    setKeyMsg('API key removed from this phone.')
  }

  function connectServer() {
    const cleaned = serverDraft.trim().replace(/\/+$/, '')
    if (!ORIGIN_PATTERN.test(cleaned)) {
      setServerErr('Enter a valid HTTPS server URL (e.g. https://tarun-appcheck.duckdns.org).')
      return
    }
    setServerErr('')
    setAndroidServerOrigin(cleaned)
  }

  return (
    <>
      <h1>Settings</h1>
      <p className="hint-copy">
        Appearance, API access key, server URL, USB mode, and AI assistant status.
      </p>

      <section className="paper settings-card">
        <div className="settings-head">
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          <strong>Appearance</strong>
        </div>
        <p className="settings-sub">Current theme: {theme === 'dark' ? 'Dark' : 'Light'} mode.</p>
        <button type="button" className="outline-btn" onClick={onToggleTheme}>
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          Switch to {theme === 'dark' ? 'light' : 'dark'} theme
        </button>
      </section>

      <section className="paper settings-card">
        <div className="settings-head">
          <KeyRound size={18} />
          <strong>API key</strong>
          <em className={hasKey ? 'yes' : 'maybe'}>{hasKey ? 'Saved' : 'Not set'}</em>
        </div>
        <p className="settings-sub">
          Shared key from <code>APPCHECK_API_KEY</code> on your server. Sent as X-API-Key.
        </p>
        <input
          type="password"
          className="settings-input"
          value={apiKeyDraft}
          onChange={(e) => setApiKeyDraft(e.target.value)}
          placeholder="Paste APPCHECK_API_KEY"
          aria-label="AppCheck API key"
          autoComplete="off"
          spellCheck={false}
        />
        <div className="pair" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className="solid"
            style={{ margin: 0 }}
            disabled={keyBusy}
            onClick={() => void saveKey()}
          >
            {keyBusy ? 'Checking…' : 'Save key'}
          </button>
          {hasKey ? (
            <button type="button" onClick={clearKey}>
              Clear key
            </button>
          ) : null}
        </div>
        {keyMsg ? (
          <p className="settings-msg" role="status">
            {keyMsg}
          </p>
        ) : null}
        {keyErr ? (
          <p className="assistant-error" role="alert">
            {keyErr}
          </p>
        ) : null}
      </section>

      {android ? (
        <section className="paper settings-card">
          <div className="settings-head">
            <Server size={18} />
            <strong>Server connection</strong>
            <em className="maybe">{usb ? 'USB' : 'Cloud'}</em>
          </div>
          <p className="settings-sub">
            Current: <code>{window.location.origin}</code>
          </p>
          <input
            type="url"
            className="settings-input"
            value={serverDraft}
            onChange={(e) => setServerDraft(e.target.value)}
            placeholder="https://your-appcheck-server"
            aria-label="AppCheck server URL"
          />
          <div className="pair" style={{ marginBottom: 0 }}>
            <button type="button" className="solid" style={{ margin: 0 }} onClick={connectServer}>
              Connect URL
            </button>
            <button type="button" onClick={() => switchAndroidConnection(!usb)}>
              {usb ? 'Use hosted API' : 'Use USB API'}
            </button>
          </div>
          {serverErr ? (
            <p className="assistant-error" role="alert">
              {serverErr}
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="paper settings-card">
        <div className="settings-head">
          <Sparkles size={18} />
          <strong>AI Assistant (Ollama)</strong>
          <em className={aiStatus?.available && aiStatus.model_installed ? 'yes' : 'maybe'}>
            {aiStatus?.available && aiStatus.model_installed ? 'Ready' : 'Offline'}
          </em>
        </div>
        <p className="settings-sub">
          {aiStatus
            ? aiStatus.message
            : 'Check whether Ollama is reachable from your AppCheck server.'}
        </p>
        {health ? (
          <dl className="settings-dl">
            <div>
              <dt>API</dt>
              <dd>{health.live ? 'Online' : 'Offline'}</dd>
            </div>
            <div>
              <dt>Database</dt>
              <dd>{health.checks.database ?? 'unknown'}</dd>
            </div>
            <div>
              <dt>Redis queue</dt>
              <dd>{health.checks.redis ?? 'unknown'}</dd>
            </div>
            <div>
              <dt>MobSF</dt>
              <dd>{health.checks.mobsf ?? 'unknown'}</dd>
            </div>
          </dl>
        ) : null}
        <button
          type="button"
          className="outline-btn"
          disabled={checking}
          onClick={() => void refreshStatus()}
        >
          <RefreshCw size={16} className={checking ? 'animate-spin' : ''} />
          {checking ? 'Checking…' : 'Refresh status'}
        </button>
      </section>
    </>
  )
}

export function Phone() {
  const { path, query } = useRoute()
  const [apps, setApps] = useState<InstalledApp[]>([])
  const [items, save] = useState(saved)
  const [search, setSearch] = useState('')
  const [sortMode, setSortMode] = useState<SortMode>('name')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [deep, setDeep] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [theme, setTheme] = useState<Theme>(() => currentTheme())
  const [showSplash, setShowSplash] = useState(true)
  const dismissSplash = useCallback(() => setShowSplash(false), [])
  const reports = path === '/reports' || path === '/scans'
  const file = path === '/apk'
  const settingsPage = path === '/settings'
  const d = !settingsPage ? items.find((x) => String(x.time) === query.get('local')) : undefined

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = apps.filter((a) => (a.label + ' ' + a.package).toLowerCase().includes(q))
    if (sortMode === 'asc') {
      return [...filtered].sort((a, b) => (a.sizeBytes ?? 0) - (b.sizeBytes ?? 0))
    }
    if (sortMode === 'desc') {
      return [...filtered].sort((a, b) => (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0))
    }
    return filtered
  }, [apps, search, sortMode])

  function cycleSort() {
    setSortMode((prev) => (prev === 'name' ? 'asc' : prev === 'asc' ? 'desc' : 'name'))
  }

  function toggleTheme() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    applyTheme(next)
    storeTheme(next)
  }

  async function load() {
    setLoading(true)
    setError('')
    try {
      setApps(await listInstalledApps())
    } catch {
      setError('Could not load apps. Reopen AppCheck after updating Android System WebView.')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    void load()
  }, [])
  useEffect(() => {
    document.documentElement.scrollTop = 0
    setDeleting(false)
  }, [path, d?.time])
  function persist(next: RecordItem[]) {
    save(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      try {
        // Fallback: drop cached data-URL icons if storage quota is full.
        const stripped = next.map(({ icon: _unused, ...rest }) => {
          void _unused
          return rest
        })
        localStorage.setItem(key, JSON.stringify(stripped))
      } catch {
        setError('Could not save changes to phone storage.')
      }
    }
  }
  async function scan(pkg?: string) {
    setBusy(true)
    setError('')
    try {
      const result = pkg ? await readPermissions(pkg) : await inspect(deep ? 'deep' : 'quick')
      if (result) {
        const matchedIcon = pkg ? apps.find((a) => a.package === pkg)?.icon : undefined
        const entry: RecordItem = matchedIcon ? { ...result, icon: matchedIcon } : result
        persist([entry, ...items].slice(0, 30))
        navigate(path + '?local=' + result.time, { replace: !!d })
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not finish the scan.')
    } finally {
      setBusy(false)
    }
  }

  const selectedIcon = d
    ? d.icon ?? apps.find((a) => a.package === d.pkg)?.icon
    : undefined

  const sortLabel =
    sortMode === 'asc' ? 'Low → High' : sortMode === 'desc' ? 'High → Low' : 'Size'
  const SortIcon =
    sortMode === 'asc'
      ? ArrowUpNarrowWide
      : sortMode === 'desc'
        ? ArrowDownWideNarrow
        : ArrowUpDown

  return (
    <main className="phone">
      {showSplash ? <SplashScreen onDone={dismissSplash} durationMs={3000} /> : null}
      <header className={`top-bar ${d ? 'is-app' : ''}`}>
        {d || settingsPage ? (
          <button
            className="back-btn"
            aria-label="Go back"
            onClick={() => navigate(settingsPage ? '/' : path, { replace: true })}
          >
            <ArrowLeft />
          </button>
        ) : (
          <span className="brand-mark">
            <ShieldCheck />
          </span>
        )}
        {d ? (
          <div className="header-app">
            {selectedIcon ? (
              <img className="header-app-icon" src={selectedIcon} alt="" width="34" height="34" />
            ) : (
              <span className="header-app-fallback" aria-hidden="true">
                <FileBox size={18} />
              </span>
            )}
            <div className="header-app-text">
              <strong className="brand-title">{d.name}</strong>
              <small className="header-app-sub">
                {d.version ? `v${d.version}` : d.mode === 'installed' ? 'Installed' : 'APK file'}
              </small>
            </div>
          </div>
        ) : (
          <strong className="brand-title">
            {settingsPage ? 'Settings' : file ? 'APK File' : reports ? 'Reports' : 'AppCheck'}
          </strong>
        )}
      </header>

      {error && <p role="alert" className="alert-line">{error}</p>}

      {settingsPage ? (
        <PhoneSettings theme={theme} onToggleTheme={toggleTheme} />
      ) : d ? (
        <Result
          key={d.time}
          d={d}
          appIcon={selectedIcon}
          busy={busy}
          refresh={() => scan(d.pkg)}
          onScanLinked={(scanId) =>
            persist(items.map((item) => (item.time === d.time ? { ...item, scanId } : item)))
          }
          onSaveScore={(lastScore, lastGrade, lastRisk) => {
            if (d.lastScore === lastScore && d.lastGrade === lastGrade && d.lastRisk === lastRisk) {
              return
            }
            persist(
              items.map((item) =>
                item.time === d.time ? { ...item, lastScore, lastGrade, lastRisk } : item,
              ),
            )
          }}
          prior={items.find(
            (x) =>
              x.pkg === d.pkg &&
              x.time < d.time &&
              (d.mode === 'installed'
                ? x.mode === 'installed'
                : x.mode !== 'installed' && x.hash !== d.hash),
          )}
        />
      ) : reports ? (
        <>
          <h1>Reports</h1>
          <p className="hint-copy">The latest 30 checks are saved on this phone.</p>
          <PrivacyCockpit
            items={items}
            onOpenReport={(time) => navigate('/reports?local=' + time)}
          />
          {items.length ? (
            <section className="paper">
              {items.map((x) => (
                <button
                  className="row app-row"
                  key={x.time}
                  onClick={() => navigate('/reports?local=' + x.time)}
                >
                  {x.icon ? (
                    <img className="app-icon" src={x.icon} alt="" width="40" height="40" />
                  ) : x.mode === 'installed' ? (
                    <Smartphone />
                  ) : (
                    <FileBox />
                  )}
                  <span className="app-meta">
                    <strong>{x.name}</strong>
                    <small>
                      {x.mode === 'installed' ? 'Permissions' : x.mode + ' APK'} · {stamp(x)}
                    </small>
                  </span>
                  <span className="app-right">
                    {typeof x.lastScore === 'number' ? (
                      <span
                        className={`size-chip report-score ${
                          x.lastScore <= 25 ? 'tone-good' : x.lastScore <= 55 ? 'tone-warn' : 'tone-bad'
                        }`}
                      >
                        {x.lastScore}
                        {x.lastGrade ? ` · ${x.lastGrade}` : ''}
                      </span>
                    ) : null}
                    <ChevronRight className="row-chevron" />
                  </span>
                </button>
              ))}
            </section>
          ) : (
            <div className="blank">
              <History />
              <h2>No reports yet</h2>
              <p>Select an installed app to create your first report.</p>
              <a className="solid" href="#/">
                Choose an app
              </a>
            </div>
          )}
        </>
      ) : file ? (
        <>
          <h1>Scan an APK</h1>
          <p className="hint-copy">
            Check an Android installation file without installing or uploading it.
          </p>
          <section className="paper">
            {[false, true].map((v) => (
              <button
                key={String(v)}
                aria-pressed={deep === v}
                className="row"
                disabled={busy}
                onClick={() => setDeep(v)}
              >
                <ScanLine />
                <span>
                  <strong>{v ? 'Deep scan' : 'Quick scan'}</strong>
                  <small>
                    {v
                      ? 'Adds signer fingerprints and component counts'
                      : 'Package details, permissions and SHA-256'}
                  </small>
                </span>
                <i />
              </button>
            ))}
          </section>
          <button disabled={busy} className="solid" onClick={() => scan()}>
            <FileBox />
            {busy ? 'Reading file…' : 'Choose APK'}
          </button>
          <p className="hint-copy">One standalone .apk file up to 300 MiB.</p>
        </>
      ) : (
        <>
          <label className="search-box">
            <Search />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search apps or packages"
              aria-label="Search apps"
            />
            {search ? (
              <button
                type="button"
                className="search-clear"
                aria-label="Clear search"
                onClick={() => setSearch('')}
              >
                <X size={15} />
              </button>
            ) : null}
          </label>
          <div className="line apps-toolbar">
            <h2>
              Installed apps <small>{visible.length}</small>
            </h2>
            <div className="toolbar-actions">
              <button
                type="button"
                className={`sort-pill ${sortMode !== 'name' ? 'active' : ''}`}
                aria-label={`Sort apps by size (${sortLabel})`}
                title="Cycle size sort: Low to High, High to Low, Name"
                onClick={cycleSort}
              >
                <SortIcon size={14} />
                <span>{sortLabel}</span>
              </button>
              <button
                type="button"
                className="icon-round"
                aria-label="Refresh apps"
                disabled={loading || busy}
                onClick={load}
              >
                <RefreshCw className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>
          {loading ? (
            <p role="status" className="hint-copy">
              Reading your app list…
            </p>
          ) : !visible.length ? (
            <p className="hint-copy">
              {search
                ? 'No matching apps. Try another name.'
                : 'Android did not return any visible apps.'}
            </p>
          ) : (
            <section className="paper app-list anim-rise">
              {visible.map((a, idx) => (
                <button
                  className="row app-row anim-item"
                  style={{ animationDelay: `${Math.min(idx, 10) * 24}ms` }}
                  key={a.package}
                  disabled={busy}
                  onClick={() => scan(a.package)}
                >
                  {icon(a)}
                  <span className="app-meta">
                    <strong>{a.label}</strong>
                    <small>{a.package}</small>
                  </span>
                  <span className="app-right">
                    {a.sizeBytes ? (
                      <span className="size-chip">{formatBytes(a.sizeBytes)}</span>
                    ) : null}
                    <ChevronRight className="row-chevron" />
                  </span>
                </button>
              ))}
            </section>
          )}
          <p className="hint-copy list-footnote">Only apps visible to AppCheck are listed.</p>
        </>
      )}

      {d && (
        <div className="pair">
          {deleting ? (
            <>
              <button onClick={() => setDeleting(false)}>
                <X />
                Cancel
              </button>
              <button
                onClick={() => {
                  persist(items.filter((x) => x !== d))
                  navigate(path, { replace: true })
                }}
              >
                Confirm deletion
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => {
                  const closed = Array.from(
                    document.querySelectorAll<HTMLDetailsElement>('details:not([open])'),
                  )
                  closed.forEach((x) => (x.open = true))
                  openPrintDialog()
                }}
              >
                <Printer />
                Save PDF
              </button>
              <button onClick={() => setDeleting(true)}>
                <Trash2 />
                Delete
              </button>
            </>
          )}
        </div>
      )}

      <nav className="pill-dock" aria-label="Bottom navigation">
        <a href="#/" aria-current={!reports && !file && !settingsPage ? 'page' : undefined}>
          <LayoutGrid />
          <span>Apps</span>
        </a>
        <a href="#/apk" aria-current={file ? 'page' : undefined}>
          <FileBox />
          <span>APK</span>
        </a>
        <a href="#/reports" aria-current={reports ? 'page' : undefined}>
          <History />
          <span>Reports</span>
        </a>
        <button
          type="button"
          className="dock-action"
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          onClick={toggleTheme}
        >
          {theme === 'dark' ? <Sun /> : <Moon />}
          <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>
        <a
          href="#/settings"
          aria-label="Open settings"
          aria-current={settingsPage ? 'page' : undefined}
        >
          <Settings />
          <span>Settings</span>
        </a>
      </nav>
    </main>
  )
}
