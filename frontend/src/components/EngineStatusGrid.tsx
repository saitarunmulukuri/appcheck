import { AlertTriangle, CheckCircle2, Clock, Cpu, XCircle } from 'lucide-react'

import type { ScanEngine } from '@/lib/api'

const ENGINE_TITLES: Record<string, string> = {
  mobsf: 'MobSF',
  androguard: 'Androguard',
  quark: 'Quark Engine',
}

const ENGINE_DESCRIPTIONS: Record<string, string> = {
  mobsf: 'Mobile Security Framework static rules & manifest checks',
  androguard: 'APK structure, XML manifest & DEX bytecode API analysis',
  quark: 'Android suspicious behaviour & API call sequence engine',
}

function statusMeta(status: string) {
  switch (status) {
    case 'COMPLETED':
      return {
        label: 'Completed',
        badge: 'border-emerald-500/40 bg-emerald-500/10 text-foreground',
        icon: <CheckCircle2 className="h-4 w-4 text-emerald-500" aria-hidden="true" />,
      }
    case 'UNAVAILABLE':
      return {
        label: 'Unavailable',
        badge: 'border-amber-500/50 bg-amber-500/10 text-foreground',
        icon: <AlertTriangle className="h-4 w-4 text-amber-500" aria-hidden="true" />,
      }
    case 'FAILED':
      return {
        label: 'Failed',
        badge: 'border-foreground bg-foreground text-background',
        icon: <XCircle className="h-4 w-4" aria-hidden="true" />,
      }
    case 'SKIPPED':
      return {
        label: 'Skipped',
        badge: 'border-border bg-secondary text-muted-foreground',
        icon: <Clock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />,
      }
    case 'RUNNING':
      return {
        label: 'Running',
        badge: 'border-foreground/40 bg-secondary text-foreground',
        icon: <Cpu className="h-4 w-4 animate-pulse" aria-hidden="true" />,
      }
    default:
      return {
        label: 'Pending',
        badge: 'border-border bg-transparent text-muted-foreground',
        icon: <Clock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />,
      }
  }
}

function formatDuration(durationMs: number | null): string {
  if (durationMs === null) {
    return '—'
  }
  if (durationMs < 1000) {
    return `${durationMs} ms`
  }
  return `${(durationMs / 1000).toFixed(2)} s`
}

export function EngineStatusGrid({
  engines,
  scanCompleteness,
}: {
  engines: ScanEngine[]
  scanCompleteness?: string
}) {
  if (engines.length === 0) {
    return null
  }
  const completedCount = engines.filter((e) => e.status === 'COMPLETED').length
  const isPartial = scanCompleteness === 'partial' || completedCount < engines.length

  return (
    <section className="space-y-3" aria-label="Analysis engines">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="card-title">Analysis engines</h2>
          <p className="card-description">
            {completedCount} of {engines.length} engines completed independently.
          </p>
        </div>
        {isPartial ? (
          <span className="badge border-amber-500/50 bg-amber-500/10 text-foreground">
            Partial analysis ({completedCount}/{engines.length})
          </span>
        ) : (
          <span className="badge border-emerald-500/40 bg-emerald-500/10 text-foreground">
            Complete 3-engine run
          </span>
        )}
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {engines.map((engine) => {
          const meta = statusMeta(engine.status)
          return (
            <article key={engine.engine_name} className="card flex flex-col justify-between p-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {meta.icon}
                    <h3 className="text-sm font-semibold text-foreground">
                      {ENGINE_TITLES[engine.engine_name] ?? engine.engine_name}
                    </h3>
                  </div>
                  <span className={`badge ${meta.badge}`}>{meta.label}</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  {ENGINE_DESCRIPTIONS[engine.engine_name] ?? 'Static APK analysis engine'}
                </p>
              </div>

              <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-border pt-3 text-xs">
                <div>
                  <dt className="text-muted-foreground">Version</dt>
                  <dd className="mt-0.5 truncate font-mono text-foreground">
                    {engine.engine_version ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Duration</dt>
                  <dd className="mt-0.5 font-mono text-foreground">
                    {formatDuration(engine.duration_ms)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Findings</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                    {engine.finding_count}
                  </dd>
                </div>
              </dl>

              {engine.error_message ? (
                <p className="mt-2.5 rounded border border-border bg-secondary/50 px-2.5 py-1.5 text-[11px] leading-relaxed text-muted-foreground">
                  {engine.error_message}
                </p>
              ) : null}
            </article>
          )
        })}
      </div>
    </section>
  )
}
