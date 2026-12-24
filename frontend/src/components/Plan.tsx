import type { Finding } from '@/lib/api'
const weights: Record<string, number> = { Critical: 30, High: 15, Medium: 6, Low: 2, Info: 0 }
export function Plan({ findings, print = false }: { findings: Finding[]; print?: boolean }) {
  const groups = new Map<string, Finding[]>()
  for (const f of findings) {
    if (f.category.toLowerCase() === 'permission') continue
    const key = JSON.stringify([f.category, f.title.trim().toLowerCase(), f.file_path, f.evidence])
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(f)
  }
  function penalty(f: Finding) {
    return Math.ceil(
      (weights[f.severity] ?? 0) *
        (f.confidence.toLowerCase() === 'high' ? 1 : 0.5) *
        (f.evidence?.trim() ? 1 : 0.5),
    )
  }
  const issues = [...groups.values()]
    .map((rows) => rows.sort((a, b) => penalty(b) - penalty(a)))
    .sort((a, b) => penalty(b[0]) - penalty(a[0]))
  const score = Math.max(0, 100 - issues.reduce((sum, [f]) => sum + penalty(f), 0))
  const grade = score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : score >= 60 ? 'D' : 'F'
  if (!issues.length)
    return <p className="card p-4">No findings to grade. Permissions are excluded from scoring.</p>
  const links = new Map<string, Finding[]>()
  for (const [f] of issues) {
    for (const node of [f.category, f.file_path, f.masvs_category]) {
      if (!node) continue
      const linked = links.get(node) ?? []
      if (!linked.includes(f)) linked.push(f)
      links.set(node, linked)
    }
  }
  const connected = [...links].filter(([, rows]) => rows.length > 1)
  return (
    <section className="card p-4 review space-y-3">
      <div className="flex gap-4 items-center">
        <div
          className="rounded-full shrink-0 w-20 h-20 grid place-content-center text-xl font-semibold"
          style={{
            background:
              'radial-gradient(closest-side,hsl(var(--card)) 85%,transparent 86%),conic-gradient(#5082f7 ' +
              score +
              '%,hsl(var(--secondary)) 0)',
          }}
        >
          {score}
        </div>
        <div>
          <h2>
            Grade {grade} · {score}/100
          </h2>
          <p>MobSF · {issues.length} distinct findings</p>
        </div>
      </div>
      <details open={print}>
        <summary>How the score works</summary>Exclude permission findings. Start at 100. Subtract 30
        for critical, 15 for high, 6 for medium and 2 for low. Halve for lower confidence and again
        for missing evidence. Round deductions up. Count identical title, category, location and
        evidence once using the largest deduction. Minimum 0. A ≥90, B ≥80, C ≥70, D ≥60, otherwise
        F. This heuristic covers reported findings only. Runtime behaviour remains untested.
      </details>
      <details open={print}>
        <summary className="font-semibold">
          Finding relationships · {connected.length} shared links
        </summary>
        <p className="card-description">
          Findings linked by file, category or MASVS group. Tap a finding to open its evidence.
        </p>
        {!connected.length && <p>No shared groups found.</p>}
        {connected.map(([node, rows]) => (
          <div key={node} className="my-4">
            <strong className="inline-block rounded-lg bg-accent px-3 py-1">{node}</strong>
            <div className="ml-4 border-l-2 border-primary">
              {rows.map((f) => (
                <button
                  type="button"
                  key={f.id}
                  className="block min-h-11 text-left text-sm"
                  onClick={() => {
                    const target = document.getElementById(
                      'fix-' + f.id,
                    ) as HTMLDetailsElement | null
                    if (target) {
                      target.open = true
                      target.scrollIntoView({ block: 'center' })
                      target.querySelector('summary')?.focus({ preventScroll: true })
                    }
                  }}
                >
                  <span className="text-primary">━ ● #{f.id}</span> {f.title}
                </button>
              ))}
            </div>
          </div>
        ))}
      </details>
      <h2>Fix priorities</h2>
      <p className="card-description">
        Follow each source to its category and recommended action. Shared categories do not
        establish causation.
      </p>
      {issues.map((rows) => {
        const f = rows[0],
          cost = penalty(f)
        const label =
          cost >= 15 && f.confidence.toLowerCase() === 'high' && f.evidence?.trim()
            ? 'Fix immediately'
            : !cost
              ? 'Informational'
              : !f.evidence?.trim() || f.confidence.toLowerCase() !== 'high'
                ? 'Manual review'
                : 'Fix soon'
        return (
          <details id={'fix-' + f.id} key={f.id} open={print} className="border-t pt-3">
            <summary className="cursor-pointer">
              <small className="block font-semibold text-primary">
                {label} · −{cost}
              </small>
              {f.title}
            </summary>
            <div className="ml-2 pl-4 border-l-2 border-primary my-3">
              <code>{rows.map((r) => r.source + ' #' + r.id).join(', ')}</code>
              <strong>
                ↳ {f.category} · {f.confidence} confidence
              </strong>
              <p>{f.description}</p>
              <code>{f.evidence || 'Evidence unavailable'}</code>
              <p>↳ {f.recommendation || 'Confirm the finding with the app developer.'}</p>
            </div>
          </details>
        )
      })}
    </section>
  )
}
