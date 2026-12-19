import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'

import { HomePage } from '@/pages/HomePage'
import { ReportPage } from '@/pages/ReportPage'
import { ScanDetailPage } from '@/pages/ScanDetailPage'

type View =
  | { page: 'home' }
  | { page: 'detail'; scanId: string }
  | { page: 'report'; scanId: string }

export default function App() {
  const [view, setView] = useState<View>({ page: 'home' })

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
        <header className="mb-6 flex items-center gap-3 print:hidden">
          <ShieldCheck className="h-8 w-8 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">PayShield</h1>
            <p className="text-sm text-muted-foreground">
              APK security analysis - live results from the real API
            </p>
          </div>
        </header>

        {view.page === 'home' ? (
          <HomePage onOpen={(scanId) => setView({ page: 'detail', scanId })} />
        ) : null}

        {view.page === 'detail' ? (
          <ScanDetailPage
            scanId={view.scanId}
            onBack={() => setView({ page: 'home' })}
            onReport={(scanId) => setView({ page: 'report', scanId })}
          />
        ) : null}

        {view.page === 'report' ? (
          <ReportPage
            scanId={view.scanId}
            onBack={() => setView({ page: 'detail', scanId: view.scanId })}
          />
        ) : null}
      </div>
    </main>
  )
}
