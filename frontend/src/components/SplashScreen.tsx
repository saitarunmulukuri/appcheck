import { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'

interface SplashScreenProps {
  onDone: () => void
  durationMs?: number
}

export function SplashScreen({ onDone, durationMs = 3000 }: SplashScreenProps) {
  const [fading, setFading] = useState(false)

  useEffect(() => {
    const fadeLead = 420
    const fadeAt = Math.max(0, durationMs - fadeLead)
    const fadeTimer = window.setTimeout(() => setFading(true), fadeAt)
    const doneTimer = window.setTimeout(() => onDone(), durationMs)
    return () => {
      window.clearTimeout(fadeTimer)
      window.clearTimeout(doneTimer)
    }
  }, [durationMs, onDone])

  return (
    <div
      className={`splash-overlay ${fading ? 'is-fading' : ''}`}
      role="status"
      aria-label="Loading AppCheck"
      onClick={() => {
        setFading(true)
        window.setTimeout(onDone, 220)
      }}
    >
      <div className="splash-ambient" aria-hidden="true" />
      <div className="splash-stage">
        <div className="splash-bezel">
          <div className="splash-screw tl" aria-hidden="true" />
          <div className="splash-screw tr" aria-hidden="true" />
          <div className="splash-screw bl" aria-hidden="true" />
          <div className="splash-screw br" aria-hidden="true" />
          <div className="splash-ring">
            <div className="splash-lens">
              <div className="splash-sheen" aria-hidden="true" />
              <div className="splash-sweep" aria-hidden="true" />
              <ShieldCheck className="splash-shield" aria-hidden="true" />
            </div>
          </div>
        </div>

        <h1 className="splash-wordmark">AppCheck</h1>
        <p className="splash-subtitle">ANDROID SECURITY INSTRUMENT</p>

        <div className="splash-progress-well" aria-hidden="true">
          <div
            className="splash-progress-fill"
            style={{ animationDuration: `${Math.max(400, durationMs - 320)}ms` }}
          />
        </div>

        <div className="splash-status-row">
          <span className="splash-led" aria-hidden="true" />
          <span className="splash-status-text">Initializing scanners…</span>
        </div>
      </div>
    </div>
  )
}
