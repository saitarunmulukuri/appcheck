import { useState } from 'react'
import { Assistant } from '@/components/Assistant'
import { navigate, useRoute } from '@/lib/router'
import { Fingerprint, ChevronRight, ScanLine, Layers, Printer } from 'lucide-react'
import { inspect, openPrintDialog, type Review } from '@/lib/android'

const store = 'appcheck.device.v1'
const resources = [
  [
    'Call history',
    'READ_CALL_LOG WRITE_CALL_LOG',
    'Check whether the app handles calls. Restrict access if it only places calls.',
  ],
  [
    'Contacts',
    'READ_CONTACTS WRITE_CONTACTS GET_ACCOUNTS',
    'Prefer choosing individual contacts for sharing.',
  ],
  [
    'Messages',
    'READ_SMS RECEIVE_SMS SEND_SMS RECEIVE_MMS',
    'Review messaging features. Use one-time code autofill when possible.',
  ],
  [
    'Photos & video',
    'READ_MEDIA_IMAGES READ_MEDIA_VIDEO READ_MEDIA_VISUAL_USER_SELECTED',
    'Check whether selected photos or the system picker would suffice.',
  ],
  ['Camera', 'CAMERA', 'Allow only while capturing photos or scanning codes.'],
  ['Microphone', 'RECORD_AUDIO', 'Limit to active recording and calls.'],
  [
    'Location',
    'ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION ACCESS_BACKGROUND_LOCATION',
    'Prefer approximate location while using the app.',
  ],
  [
    'Phone identity',
    'READ_PHONE_STATE READ_PHONE_NUMBERS',
    'Review whether calling features require phone details.',
  ],
  [
    'Storage',
    'READ_EXTERNAL_STORAGE WRITE_EXTERNAL_STORAGE MANAGE_EXTERNAL_STORAGE',
    'Prefer the system file picker for individual documents.',
  ],
]
function history(): Review[] {
  try {
    return JSON.parse(localStorage.getItem(store) || '[]')
  } catch {
    return []
  }
}
export function DeviceScan({ connection, retry }: { connection: string; retry: () => void }) {
  const [items, setItems] = useState(history)
  const route = useRoute()
  const current = items.find((x) => String(x.time) === route.query.get('local'))
  function select(item: Review | null) {
    navigate(route.path + (item ? '?local=' + item.time : ''), { replace: !item })
    document.documentElement.scrollTop = 0
  }
  const [mode, setMode] = useState<Review['mode']>('quick')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  function save(next: Review[]) {
    setItems(next)
    try {
      localStorage.setItem(store, JSON.stringify(next))
    } catch {
      setError('Device history could not be saved.')
    }
  }
  async function start() {
    setBusy(true)
    setError('')
    try {
      const data = await inspect(mode)
      if (data) {
        save([data, ...items].slice(0, 30))
        select(data)
        document.documentElement.scrollTop = 0
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not inspect this file.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-5 review">
      {error && <p role="alert">{error}</p>}
      {current ? (
        <>
          <button className="btn btn-secondary print:hidden" onClick={() => select(null)}>
            ← Device scans
          </button>
          <Details
            data={current}
            previous={items.find(
              (x) => x.time < current.time && x.pkg === current.pkg && x.hash !== current.hash,
            )}
          />
          <div className="flex gap-2 print:hidden">
            <button className="btn btn-primary" onClick={openPrintDialog}>
              <Printer size={16} />
              Save PDF
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => {
                if (window.confirm('Remove this report from device history?')) {
                  save(items.filter((x) => x !== current))
                  select(null)
                }
              }}
            >
              Delete report
            </button>
          </div>
        </>
      ) : (
        <>
          <section className="hero">
            <Fingerprint size={168} strokeWidth={1} aria-hidden />
            <small>ANDROID / ON DEVICE</small>
            <h1>Inspect an app</h1>
            <p>Review an APK before installing it. Your file stays on this phone.</p>
            <div className="flex gap-2 my-5">
              {(['quick', 'deep'] as const).map((m) => (
                <button
                  key={m}
                  disabled={busy}
                  aria-pressed={mode === m}
                  onClick={() => setMode(m)}
                >
                  {m === 'quick' ? <ScanLine size={18} /> : <Layers size={18} />}
                  {m === 'quick' ? 'Quick Scan' : 'Deep Scan'}
                </button>
              ))}
            </div>
            <p>
              {mode === 'quick'
                ? 'Package details, permissions and file fingerprint.'
                : 'All quick checks plus signing certificates and Android component counts.'}
            </p>
            <button className="choose" onClick={start} disabled={busy}>
              {busy ? 'Waiting for Android…' : 'Choose APK'}
              <ChevronRight size={19} />
            </button>
          </section>
          <a href="#/upload" className="card flex items-center justify-between p-4">
            <div>
              <strong>Server analysis</strong>
              <p className="card-description">Upload an authorised APK to MobSF</p>
            </div>
            <ChevronRight />
          </a>
          {connection !== 'ok' && (
            <div className="text-sm text-muted-foreground">
              Server {connection} ·{' '}
              <button onClick={retry} className="underline">
                Reconnect
              </button>{' '}
              · <a href="#/settings">Settings</a>
            </div>
          )}
          <h2>Device history</h2>
          {!items.length ? (
            <p className="card-description">Your last 30 local reports will appear here.</p>
          ) : (
            <div className="card divide-y">
              {items.map((x) => (
                <button
                  className="w-full p-4 text-left flex items-center justify-between gap-2"
                  key={x.time}
                  onClick={() => select(x)}
                >
                  <span className="min-w-0">
                    <strong className="block truncate">{x.name}</strong>
                    <small>
                      {x.mode} · {new Date(x.time).toLocaleString()}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
function Details({ data: d, previous: p }: { data: Review; previous?: Review }) {
  const entries = resources
    .map(([title, keys, tip]) => ({
      title,
      tip,
      matches: keys.split(' ').filter((x) => d.permissions.includes(x)),
    }))
    .sort((a, b) => b.matches.length - a.matches.length)
  return (
    <>
      <section className="hero">
        <small>{d.mode.toUpperCase()} SCAN · ANDROID PACKAGE MANAGER</small>
        <h1>{d.name}</h1>
        <p>
          {d.pkg} · {d.version} ({d.code})
        </p>
        <p>{new Date(d.time).toLocaleString()}</p>
      </section>
      <section className="card p-4 space-y-3">
        <h2>Package details</h2>
        <p>
          Minimum SDK {d.min} · Target SDK {d.target}
        </p>
        <strong>File SHA-256</strong>
        <code>{d.hash}</code>
        {d.components ? (
          <>
            <p>
              {Object.entries(d.components)
                .map(([k, v]) => k + ' ' + v)
                .join(' · ')}
            </p>
            <strong>Signer SHA-256</strong>
            {d.signers?.length ? (
              d.signers.map((s) => <code key={s}>{s}</code>)
            ) : (
              <p>Unavailable</p>
            )}
          </>
        ) : (
          <p>Signing and components skipped in Quick Scan.</p>
        )}
      </section>
      {p && (
        <section className="card p-4">
          <h2>Changes since {p.version || p.code}</h2>
          <p>
            Added · {d.permissions.filter((x) => !p.permissions.includes(x)).join(', ') || 'None'}
          </p>
          <p>
            Removed · {p.permissions.filter((x) => !d.permissions.includes(x)).join(', ') || 'None'}
          </p>
          {p.signers?.length && d.signers?.length ? (
            <p>
              Signer set{' '}
              {JSON.stringify([...p.signers].sort()) === JSON.stringify([...d.signers].sort())
                ? 'unchanged'
                : 'changed'}
            </p>
          ) : null}
        </section>
      )}
      <h2>
        Privacy review · {entries.filter((x) => x.matches.length).length} of {entries.length} areas
        flagged
      </h2>
      <p>
        Android reported these permission requests. Grants, picker use, code paths and actual access
        were not checked.
      </p>
      <div className="card divide-y">
        {entries.map((x) => (
          <div key={x.title} className="p-4">
            <strong>{x.title}</strong>
            {x.matches.length ? (
              <>
                <code>{x.matches.join(', ')}</code>
                <p>{x.tip}</p>
              </>
            ) : (
              <span className="text-muted-foreground"> · No matching request</span>
            )}
          </div>
        ))}
      </div>
      <p>All reported Android permissions</p>
      <code>{d.permissions.join(', ') || 'None reported'}</code>
      <p>
        Local review only. No server engines ran. These checks cannot establish that the app is
        safe.
      </p>
      <Assistant permissions={entries.flatMap((x) => x.matches)} />
    </>
  )
}
