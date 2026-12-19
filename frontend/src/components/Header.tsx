import { ShieldCheck } from 'lucide-react'

export function Header() {
  return (
    <header className="bg-[#0d1b33] text-white print:hidden">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-9 w-9 shrink-0 text-blue-300" aria-hidden="true" />
          <div>
            <p className="text-xl font-semibold leading-tight">PayShield</p>
            <p className="text-xs text-slate-300">Android APK Security Analyser</p>
          </div>
        </div>
        <a
          href="/PayShield-debug.apk"
          download
          className="inline-flex min-h-11 items-center rounded-lg border border-blue-300 px-4 text-sm font-medium text-blue-100"
        >
          Download APK
        </a>
      </div>
    </header>
  )
}
