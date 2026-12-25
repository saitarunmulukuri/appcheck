import { Camera, Download, MapPin, MessageSquare, Mic, Share2, Users, X, Copy, Check } from 'lucide-react'
import { useState } from 'react'

export interface CockpitItem {
  time: number
  pkg: string
  name: string
  mode: 'installed' | 'quick' | 'deep'
  permissions: string[]
  access?: Record<string, boolean>
  lastScore?: number
  lastGrade?: string | null
  lastRisk?: string | null
}

const SENSITIVE_GROUPS = [
  { key: 'camera', label: 'Camera', Icon: Camera, perms: ['CAMERA'] },
  { key: 'mic', label: 'Mic', Icon: Mic, perms: ['RECORD_AUDIO'] },
  {
    key: 'loc',
    label: 'Location',
    Icon: MapPin,
    perms: ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'ACCESS_BACKGROUND_LOCATION'],
  },
  {
    key: 'sms',
    label: 'SMS',
    Icon: MessageSquare,
    perms: ['READ_SMS', 'SEND_SMS', 'RECEIVE_SMS'],
  },
  { key: 'contacts', label: 'Contacts', Icon: Users, perms: ['READ_CONTACTS', 'WRITE_CONTACTS'] },
] as const

export function PrivacyCockpit({
  items,
  onOpenReport,
}: {
  items: CockpitItem[]
  onOpenReport: (time: number) => void
}) {
  if (!items.length) return null

  // Deduplicate by package so rescanning the same app counts once.
  const latestByPkg = new Map<string, CockpitItem>()
  for (const item of items) {
    const existing = latestByPkg.get(item.pkg)
    if (!existing || item.time > existing.time) {
      latestByPkg.set(item.pkg, item)
    }
  }
  const unique = [...latestByPkg.values()]
  const scored = unique.filter((x) => typeof x.lastScore === 'number')
  const avgScore = scored.length
    ? Math.round(scored.reduce((sum, x) => sum + (x.lastScore ?? 0), 0) / scored.length)
    : null
  const riskiest = scored.length
    ? scored.reduce((max, x) => ((x.lastScore ?? 0) > (max.lastScore ?? 0) ? x : max), scored[0])
    : null

  const avgTone =
    avgScore === null ? 'idle' : avgScore <= 25 ? 'good' : avgScore <= 55 ? 'warn' : 'bad'

  const counts = SENSITIVE_GROUPS.map((g) => {
    const count = unique.filter(
      (item) =>
        item.mode === 'installed' &&
        item.access &&
        g.perms.some((perm) => Boolean(item.access?.[perm])),
    ).length
    return { ...g, count }
  })

  return (
    <section className="paper cockpit-card anim-rise" aria-label="Device privacy cockpit">
      <div className="cockpit-head">
        <div>
          <span className="cockpit-kicker">DEVICE COCKPIT</span>
          <strong>{unique.length} unique {unique.length === 1 ? 'app' : 'apps'} audited</strong>
        </div>
        <div className={`cockpit-avg tone-${avgTone}`}>
          <strong>{avgScore !== null ? avgScore : '—'}</strong>
          <small>{avgScore !== null ? 'avg risk' : 'unscored'}</small>
        </div>
      </div>

      {riskiest ? (
        <button
          type="button"
          className="cockpit-riskiest"
          onClick={() => onOpenReport(riskiest.time)}
        >
          <span>Highest risk app</span>
          <strong>
            {riskiest.name} · {riskiest.lastScore}/100
            {riskiest.lastGrade ? ` (${riskiest.lastGrade})` : ''}
          </strong>
        </button>
      ) : null}

      <div className="cockpit-perms">
        {counts.map(({ key, label, Icon, count }) => (
          <div key={key} className={`cockpit-chip ${count > 0 ? 'has-grant' : ''}`}>
            <Icon size={14} aria-hidden="true" />
            <span>{label}</span>
            <strong>{count}</strong>
          </div>
        ))}
      </div>
    </section>
  )
}

export function ShareCardModal({
  dataUrl,
  summaryText,
  filename,
  onClose,
}: {
  dataUrl: string
  summaryText: string
  filename: string
  onClose: () => void
}) {
  const [copied, setCopied] = useState(false)
  const [note, setNote] = useState('')

  async function shareNative() {
    try {
      const res = await fetch(dataUrl)
      const blob = await res.blob()
      const file = new File([blob], filename, { type: 'image/png' })
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'AppCheck Security Card', text: summaryText })
        return
      }
      if (navigator.share) {
        await navigator.share({ title: 'AppCheck Security Card', text: summaryText })
        return
      }
      downloadPng()
    } catch {
      setNote('Share sheet unavailable — use Download PNG or Copy summary below.')
    }
  }

  function downloadPng() {
    const a = document.createElement('a')
    a.href = dataUrl
    a.download = filename
    a.click()
    setNote('Saved card image.')
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(summaryText)
      setCopied(true)
      setNote('Summary copied to clipboard.')
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setNote('Could not copy automatically on this device.')
    }
  }

  return (
    <div className="share-modal-backdrop" role="dialog" aria-modal="true" aria-label="Security card preview">
      <div className="share-modal">
        <div className="share-modal-head">
          <strong>Security report card</strong>
          <button type="button" className="icon-round" aria-label="Close preview" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <img className="share-card-img" src={dataUrl} alt="Generated AppCheck security card" />
        {note ? <p className="share-note">{note}</p> : null}
        <div className="share-actions">
          <button type="button" className="solid" onClick={() => void shareNative()}>
            <Share2 size={16} />
            Share card
          </button>
          <div className="pair share-sub-actions">
            <button type="button" onClick={downloadPng}>
              <Download size={15} />
              Save PNG
            </button>
            <button type="button" onClick={() => void copyText()}>
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? 'Copied' : 'Copy text'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
