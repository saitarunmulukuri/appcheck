import { useEffect, useState } from 'react'

export interface ScoreSpeedometerProps {
  score: number | null | undefined
  grade?: string | null
  riskLevel?: string | null
  completenessLabel?: string
  statusText?: string
  scoredFindingCount?: number
  scanning?: boolean
}

function scoreTone(
  score: number | null,
  grade?: string | null,
): 'good' | 'warn' | 'orange' | 'bad' | 'idle' {
  if (score === null) return 'idle'
  const g = (grade ?? '').toUpperCase()
  if (g === 'A' || g === 'B' || score <= 25) return 'good'
  if (g === 'C' || score <= 40) return 'warn'
  if (g === 'D' || score <= 60) return 'orange'
  return 'bad'
}

function riskTone(riskLevel?: string | null): 'good' | 'warn' | 'bad' {
  const r = (riskLevel ?? '').toLowerCase()
  if (r === 'high' || r === 'critical') return 'bad'
  if (r === 'medium') return 'warn'
  return 'good'
}

export function ScoreSpeedometer({
  score,
  grade,
  riskLevel,
  completenessLabel,
  statusText,
  scoredFindingCount,
  scanning = false,
}: ScoreSpeedometerProps) {
  const hasScore = typeof score === 'number' && Number.isFinite(score)
  const target = hasScore ? Math.max(0, Math.min(100, Math.round(score))) : 0
  const [arcValue, setArcValue] = useState(0)
  const [displayNumber, setDisplayNumber] = useState(0)

  useEffect(() => {
    if (!hasScore) {
      setArcValue(0)
      setDisplayNumber(0)
      return
    }
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (reduced || typeof window === 'undefined' || !window.requestAnimationFrame) {
      setArcValue(target)
      setDisplayNumber(target)
      return
    }

    const startRaf = window.requestAnimationFrame(() => setArcValue(target))
    const duration = 900
    const startTime = performance.now()
    let countRaf = 0

    const tick = (now: number) => {
      const elapsed = now - startTime
      const t = Math.min(1, elapsed / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      setDisplayNumber(Math.round(eased * target))
      if (t < 1) {
        countRaf = window.requestAnimationFrame(tick)
      } else {
        setDisplayNumber(target)
      }
    }
    countRaf = window.requestAnimationFrame(tick)

    return () => {
      window.cancelAnimationFrame(startRaf)
      window.cancelAnimationFrame(countRaf)
    }
  }, [hasScore, target])

  const tone = scoreTone(hasScore ? target : null, grade)
  const rTone = riskTone(riskLevel)
  const radius = 84
  const arcLen = Math.PI * radius
  const dashOffset = arcLen * (1 - arcValue / 100)
  const needleAngle = -90 + (arcValue / 100) * 180

  const ticks = [0, 25, 50, 75, 100].map((v) => {
    const rad = ((180 - (v / 100) * 180) * Math.PI) / 180
    const isMajor = v === 0 || v === 50 || v === 100
    const x1 = 120 + (radius - (isMajor ? 15 : 11)) * Math.cos(rad)
    const y1 = 114 - (radius - (isMajor ? 15 : 11)) * Math.sin(rad)
    const x2 = 120 + (radius - 6) * Math.cos(rad)
    const y2 = 114 - (radius - 6) * Math.sin(rad)
    return { v, x1, y1, x2, y2, isMajor }
  })

  return (
    <div className={`gauge-wrap gauge-${tone} ${scanning ? 'is-scanning' : ''}`}>
      <svg
        className="gauge-svg"
        viewBox="0 0 240 132"
        role={hasScore ? 'img' : undefined}
        aria-hidden={hasScore ? undefined : true}
        aria-label={
          hasScore
            ? `Risk score ${target} out of 100${grade ? `, Grade ${grade}` : ''}`
            : undefined
        }
      >
        <defs>
          <linearGradient id="riskArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--tone-good)" />
            <stop offset="48%" stopColor="var(--tone-warn)" />
            <stop offset="100%" stopColor="var(--tone-bad)" />
          </linearGradient>
        </defs>

        {/* Subtle zone background bands: 0=Safe (green left) -> 100=High risk (red right) */}
        <path className="gauge-zone gauge-zone-good" d="M 36 114 A 84 84 0 0 1 94.04 34.11" />
        <path className="gauge-zone gauge-zone-warn" d="M 94.04 34.11 A 84 84 0 0 1 169.37 46.04" />
        <path className="gauge-zone gauge-zone-bad" d="M 169.37 46.04 A 84 84 0 0 1 204 114" />

        {/* Base rail */}
        <path
          className={`gauge-track ${hasScore ? '' : 'is-empty'}`}
          d="M 36 114 A 84 84 0 0 1 204 114"
        />

        {/* Animated active gradient arc */}
        {hasScore ? (
          <path
            className="gauge-progress"
            stroke="url(#riskArcGrad)"
            d="M 36 114 A 84 84 0 0 1 204 114"
            strokeDasharray={arcLen}
            strokeDashoffset={dashOffset}
          />
        ) : null}

        {/* Active tip bead synced with arc sweep */}
        {hasScore && arcValue > 0 ? (
          <g
            className="gauge-tip gauge-tip-arm"
            style={{
              transform: `rotate(${needleAngle}deg)`,
              transformOrigin: '120px 114px',
            }}
          >
            <circle className="gauge-tip-halo" cx="120" cy="30" r="10" />
            <circle className="gauge-tip-core" cx="120" cy="30" r="5" />
          </g>
        ) : null}

        {/* Scanning radar sweep arc */}
        {scanning ? (
          <circle
            className="gauge-scan-ring"
            cx="120"
            cy="114"
            r="22"
          />
        ) : null}

        {/* Precision tick marks */}
        {ticks.map((t) => (
          <line
            key={t.v}
            className={`gauge-tick ${t.isMajor ? 'major' : ''}`}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
          />
        ))}

        {/* Weighted animated needle */}
        <g
          className="gauge-needle"
          style={{
            transform: `rotate(${hasScore ? needleAngle : -90}deg)`,
            transformOrigin: '120px 114px',
            opacity: hasScore ? 1 : scanning ? 0.6 : 0.28,
          }}
        >
          <polygon points="117.2,114 122.8,114 120,40" />
        </g>
        <circle className="gauge-hub-outer" cx="120" cy="114" r="9" />
        <circle className="gauge-hub-inner" cx="120" cy="114" r="4" />
      </svg>

      <div className="gauge-scale" aria-hidden="true">
        <span className="scale-good">0 · Safe</span>
        <span className="scale-mid">50</span>
        <span className="scale-bad">100 · High risk</span>
      </div>

      {scanning ? <div className="scan-shimmer" aria-hidden="true" /> : null}

      <div className="gauge-readout">
        {hasScore ? (
          <>
            <div className="gauge-score-line">
              <strong className="gauge-number">{displayNumber}</strong>
              <span className="gauge-denom">/100</span>
            </div>
            <div className="gauge-badges">
              {grade ? <span className={`grade-pill tone-${tone}`}>Grade {grade}</span> : null}
              {riskLevel ? (
                <span className={`risk-pill tone-${rTone}`}>{riskLevel} risk</span>
              ) : null}
            </div>
            <p className="gauge-legend">
              {target === 0
                ? 'Risk score · 0 = no scored findings found'
                : scoredFindingCount
                  ? `Risk score (0 = safest, 100 = highest) · from ${scoredFindingCount} scored findings`
                  : 'Risk score · 0 = safest, 100 = highest risk'}
            </p>
            {completenessLabel ? <small className="gauge-sub">{completenessLabel}</small> : null}
          </>
        ) : (
          <p className="gauge-idle-text">
            {statusText || 'Unscored · Run the 3 engines for a full risk score.'}
          </p>
        )}
      </div>
    </div>
  )
}
