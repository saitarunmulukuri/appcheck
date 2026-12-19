import { ShieldCheck } from 'lucide-react'

export default function App() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen max-w-4xl flex-col items-center justify-center gap-6 px-6 text-center">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <ShieldCheck className="h-8 w-8 text-primary" aria-hidden="true" />
        </div>
        <div className="space-y-3">
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-primary">PayShield</p>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
            Android financial app security analysis
          </h1>
          <p className="mx-auto max-w-2xl text-muted-foreground">
            Phase 1 project foundation. Scan uploads, findings and reports are not implemented yet.
          </p>
        </div>
      </div>
    </main>
  )
}
