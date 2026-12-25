import { Code2, Eye, HardDrive, Lock, Wifi } from 'lucide-react'
import type { Finding } from '@/lib/api'

export type RiskBucketKey = 'network' | 'storage' | 'crypto' | 'privacy' | 'code'

export interface RiskBucket {
  key: RiskBucketKey
  label: string
  count: number
  exposure: number
  tone: 'good' | 'warn' | 'bad'
}

const SEV_WEIGHT: Record<string, number> = {
  Critical: 10,
  High: 7,
  Medium: 4,
  Low: 2,
  Info: 0,
}

const CONF_FACTOR: Record<string, number> = {
  High: 1,
  Medium: 0.75,
  Low: 0.4,
}

const ICONS = {
  network: Wifi,
  storage: HardDrive,
  crypto: Lock,
  privacy: Eye,
  code: Code2,
} as const

export function bucketForFinding(f: Finding): RiskBucketKey {
  const hay = `${f.category} ${f.title}`.toLowerCase()
  if (/network|cleartext|http|ssl|tls|url|socket|certificate|hostname|trust/.test(hay)) {
    return 'network'
  }
  if (/cipher|aes|des|rc4|sha[\s_-]*1|md5|hash|digest|random|crypto|sign|janus/.test(hay)) {
    return 'crypto'
  }
  if (/tracker|clipboard|secret|password|api key|token|privacy|root|emulator|tamper/.test(hay)) {
    return 'privacy'
  }
  if (/storage|backup|external|sql|sqlite|temp file|world[\s_-]*|logging|log\./.test(hay)) {
    return 'storage'
  }
  return 'code'
}

export function computeRiskBuckets(findings: Finding[]): RiskBucket[] {
  const defs: { key: RiskBucketKey; label: string }[] = [
    { key: 'network', label: 'Network' },
    { key: 'storage', label: 'Storage' },
    { key: 'crypto', label: 'Crypto' },
    { key: 'privacy', label: 'Privacy' },
    { key: 'code', label: 'Code' },
  ]
  const stats = new Map<RiskBucketKey, { count: number; penalty: number }>()
  for (const d of defs) stats.set(d.key, { count: 0, penalty: 0 })

  for (const f of findings) {
    if ((f.category || '').toLowerCase() === 'permission') continue
    const key = bucketForFinding(f)
    const entry = stats.get(key)!
    entry.count += 1
    const w = SEV_WEIGHT[f.severity] ?? 0
    const cf = CONF_FACTOR[f.confidence] ?? 0.5
    entry.penalty += w * cf
  }

  return defs.map(({ key, label }) => {
    const { count, penalty } = stats.get(key)!
    const exposure =
      penalty <= 0 ? 0 : Math.min(100, Math.round(100 * (1 - Math.exp(-penalty / 42))))
    const tone: RiskBucket['tone'] = exposure <= 20 ? 'good' : exposure <= 50 ? 'warn' : 'bad'
    return { key, label, count, exposure, tone }
  })
}

export function RiskBreakdown({ findings }: { findings: Finding[] }) {
  if (!findings.length) return null
  const buckets = computeRiskBuckets(findings)

  return (
    <div className="risk-breakdown">
      <div className="breakdown-head">
        <strong>Risk by category</strong>
        <span>0 safe → 100 high</span>
      </div>
      <div className="breakdown-grid">
        {buckets.map((b) => {
          const Icon = ICONS[b.key]
          return (
            <div key={b.key} className="breakdown-row">
              <div className="breakdown-label">
                <Icon size={14} aria-hidden="true" />
                <span>{b.label}</span>
              </div>
              <div className="meter-well" role="progressbar" aria-label={`${b.label} exposure`} aria-valuenow={b.exposure} aria-valuemin={0} aria-valuemax={100}>
                <div
                  className={`meter-fill meter-${b.tone}`}
                  style={{ width: `${Math.max(b.count ? 4 : 0, b.exposure)}%` }}
                />
              </div>
              <div className="breakdown-val">
                <strong className={`bv-${b.tone}`}>{b.exposure}</strong>
                <small>{b.count}</small>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
