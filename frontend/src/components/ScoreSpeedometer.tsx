import { useEffect, useState } from 'react'

export interface ScoreSpeedometerProps {
  score: number | null | undefined
  grade?: string | null
  riskLevel?: string | null
  completenessLabel?: string
  statusText?: string
  scoredFindingCount?: number
}

function scoreTone(
  score: number | null,
  grade?: string | null,
): 'good' | 'warn' | 'orange' | 'bad' | 'idle' {
  if (score === null) return 'idle'
  const g = (grade ?? '').toUpperCase()
  if (g === 'A' || g === 'B' || score >= 75) return 'good'
  if (g === 'C' || score >= 60) return 'warn'
  if (g === 'D' || score >= 40) return 'orange'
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
}: ScoreSpeedometerProps) {
  const hasScore = typeof score === 'number' && Number.isFinite(score)
  const target = hasScore ? Math.max(0, Math.min(100, Math.round(score))) : 0
  const [animated, setAnimated] = useState(0)

  useEffect(() => {
    if (!hasScore) {
      setAnimated(0)
      return
    }
    const raf = window.requestAnimationFrame(() => {
      setAnimated(target)
    })
    return () => window.cancelAnimationFrame(raf)
  }, [hasScore, target])

  const tone = scoreTone(hasScore ? target : null, grade)
  const rTone = riskTone(riskLevel)
  const radius = 84
  const arcLen = Math.PI * radius
  const dashOffset = arcLen * (1 - animated / 100)
  const needleAngle = -90 + (animated / 100) * 180

  const ticks = [0, 25, 50, 75, 100].map((v) => {
    const rad = ((180 - (v / 100) * 180) * Math.PI) / 180
    const x1 = 120 + (radius - 13) * Math.cos(rad)
    const y1 = 114 - (radius - 13) * Math.sin(rad)
    const x2 = 120 + (radius - 7) * Math.cos(rad)
    const y2 = 114 - (radius - 7) * Math.sin(rad)
    return { v, x1, y1, x2, y2 }
  })

  return (
    <div className={`gauge-wrap gauge-${tone}`}>
      <svg
        className="gauge-svg"
        viewBox="0 0 240 132"
        role={hasScore ? 'img' : undefined}
        aria-hidden={hasScore ? undefined : true}
        aria-label={
          hasScore
            ? `Safety score ${target} out of 100${grade ? `, Grade ${grade}` : ''}`
            : undefined
        }
      >
        <path className="gauge-zone gauge-zone-bad" d="M 36 114 A 84 84 0 0 1 94.04 34.11" />
        <path className="gauge-zone gauge-zone-warn" d="M 94.04 34.11 A 84 84 0 0 1 169.37 46.04" />
        <path className="gauge-zone gauge-zone-good" d="M 169.37 46.04 A 84 84 0 0 1 204 114" />

        <path
          className={`gauge-track ${hasScore ? '' : 'is-empty'}`}
          d="M 36 114 A 84 84 0 0 1 204 114"
        />

        {hasScore ? (
          <path
            className="gauge-progress"
            d="M 36 114 A 84 84 0 0 1 204 114"
            strokeDasharray={arcLen}
            strokeDashoffset={dashOffset}
          />
        ) : null}

        {ticks.map((t) => (
          <line key={t.v} className="gauge-tick" x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} />
        ))}

        <g
          className="gauge-needle"
          style={{
            transform: `rotate(${hasScore ? needleAngle : -90}deg)`,
            transformOrigin: '120px 114px',
            opacity: hasScore ? 1 : 0.28,
          }}
        >
          <polygon points="117.4,114 122.6,114 120,42" />
        </g>
        <circle className="gauge-hub-outer" cx="120" cy="114" r="8" />
        <circle className="gauge-hub-inner" cx="120" cy="114" r="3.5" />
      </svg>

      <div className="gauge-scale" aria-hidden="true">
        <span className="scale-bad">0 · High risk</span>
        <span className="scale-good">100 · Safe</span>
      </div>

      <div className="gauge-readout">
        {hasScore ? (
          <>
            <div className="gauge-score-line">
              <strong className="gauge-number">{animated}</strong>
              <span className="gauge-denom">/100</span>
            </div>
            <div className="gauge-badges">
              {grade ? <span className={`grade-pill tone-${tone}`}>Grade {grade}</span> : null}
              {riskLevel ? (
                <span className={`risk-pill tone-${rTone}`}>{riskLevel} risk</span>
              ) : null}
            </div>
            <p className="gauge-legend">
              {target === 0 && scoredFindingCount
                ? `Safety score (100 = cleanest) · Clamped at 0 from ${scoredFindingCount} scored findings`
                : 'Safety score · 100 = cleanest, 0 = most findings'}
            </p>
            {completenessLabel ? <small className="gauge-sub">{completenessLabel}</small> : null}
          </>
        ) : (
          <p className="gauge-idle-text">
            {statusText || 'Unscored · Run the 3 engines for a full safety score.'}
          </p>
        )}
      </div>
    </div>
  )
}
