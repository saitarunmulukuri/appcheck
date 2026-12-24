import { ShieldAlert, ShieldCheck } from 'lucide-react'

import type { PermissionObservation } from '@/lib/api'

export function PermissionsPanel({
  permissions,
  note,
}: {
  permissions: PermissionObservation[]
  note?: string
}) {
  const sensitiveCount = permissions.filter((item) => item.sensitive).length

  return (
    <section className="card overflow-hidden" aria-label="Privacy and permissions">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-4 sm:px-5">
        <div>
          <h2 className="card-title">Privacy & permissions (informational)</h2>
          <p className="card-description">
            {permissions.length} declared permission{permissions.length === 1 ? '' : 's'} (
            {sensitiveCount} privacy-sensitive). Kept separate from security vulnerability scoring.
          </p>
        </div>
        <span className="badge border-border bg-secondary text-muted-foreground">
          Static declarations only
        </span>
      </div>

      {note ? (
        <div className="border-b border-border bg-secondary/35 px-4 py-2.5 text-xs leading-relaxed text-muted-foreground sm:px-5">
          {note}
        </div>
      ) : null}

      {permissions.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground sm:px-5">
          No manifest permissions were extracted for this scan.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs sm:text-[13px]">
            <thead>
              <tr className="border-b border-border bg-secondary/40 text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
                <th className="px-4 py-2.5 font-semibold">Permission</th>
                <th className="px-3 py-2.5 font-semibold">Sensitivity</th>
                <th className="px-3 py-2.5 font-semibold">Static checks</th>
                <th className="px-3 py-2.5 font-semibold">Purpose & review guidance</th>
                <th className="px-4 py-2.5 font-semibold">Engines</th>
              </tr>
            </thead>
            <tbody>
              {permissions.map((perm) => (
                <tr key={perm.id} className="border-b border-border align-top last:border-b-0">
                  <td className="px-4 py-3 font-mono text-xs text-foreground">
                    <div className="flex items-center gap-1.5">
                      {perm.sensitive ? (
                        <ShieldAlert
                          className="h-3.5 w-3.5 shrink-0 text-amber-500"
                          aria-hidden="true"
                        />
                      ) : (
                        <ShieldCheck
                          className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      )}
                      <span className="break-all">{perm.permission_name}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={`badge ${
                        perm.sensitive
                          ? 'border-amber-500/40 bg-amber-500/10 text-foreground'
                          : 'border-border bg-transparent text-muted-foreground'
                      }`}
                    >
                      {perm.sensitive ? 'Sensitive' : 'Standard'}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-xs text-muted-foreground">
                    <ul className="space-y-0.5">
                      <li>Declared: {perm.declared ? 'Yes' : 'No'}</li>
                      <li>Granted: Unknown (static only)</li>
                      <li>
                        API ref: {perm.api_usage_detected ? 'Detected' : 'Not observed statically'}
                      </li>
                      <li>Runtime access: Not observed</li>
                    </ul>
                    {perm.code_evidence ? (
                      <p className="mt-1 break-all font-mono text-[11px] text-foreground/80">
                        {perm.code_evidence}
                      </p>
                    ) : null}
                  </td>
                  <td className="max-w-sm px-3 py-3 leading-relaxed">
                    <p className="text-foreground">{perm.purpose}</p>
                    {perm.recommended_action ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Review: {perm.recommended_action}
                      </p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                    {perm.source_engines.join(', ') || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
