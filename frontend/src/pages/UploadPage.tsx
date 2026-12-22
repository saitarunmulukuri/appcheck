import { ClipboardCheck, FileCheck2, ListChecks, ScanSearch, ShieldAlert } from 'lucide-react'

import { hasAndroidPickers } from '@/lib/android'
import { PageHeader } from '@/components/PageHeader'
import { UploadCard } from '@/components/UploadCard'
import { formatBytes } from '@/lib/format'

interface UploadPageProps {
  maxBytes: number | null
  uploading: boolean
  progress: number | null
  connection: 'ok' | 'checking' | 'unauthorized' | 'unavailable'
  onRetry: () => void
  error: string
  onUpload: (file: File) => Promise<boolean>
}

const STEPS = [
  {
    icon: FileCheck2,
    title: 'Validation',
    text: 'The filename, size and ZIP structure are checked before anything is stored.',
  },
  {
    icon: ScanSearch,
    title: 'Static scan',
    text: 'MobSF inspects the manifest, certificate, code and embedded files without running the app.',
  },
  {
    icon: ClipboardCheck,
    title: 'Normalisation',
    text: 'Raw results are converted into findings with severity, confidence and recommended fixes.',
  },
  {
    icon: ListChecks,
    title: 'Review',
    text: 'Read the findings, payment-rule assessment and printable report on the scan page.',
  },
]

export function UploadPage({
  maxBytes,
  uploading,
  progress,
  error,
  onUpload,
  connection,
  onRetry,
}: UploadPageProps) {
  const android = hasAndroidPickers()
  const canScan = connection === 'ok'
  return (
    <div>
      <PageHeader
        title="Analyse an APK"
        description="Upload one authorised Android test build for static analysis. Results are indicators for review, not proof that an app is secure."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {android ? (
            <div className="mb-4 flex items-center gap-3">
              <a className="btn btn-secondary btn-sm" href="#/installed-apps">
                Installed apps
              </a>
              {!canScan ? (
                <p className="text-sm" role="status">
                  {connection === 'checking' ? 'Connecting to PayShield…' : null}
                  {connection === 'unauthorized' ? (
                    <a href="#/settings" className="underline">
                      Enter an API key in Settings
                    </a>
                  ) : null}
                  {connection === 'unavailable' ? (
                    <button type="button" onClick={onRetry} className="underline">
                      Retry API connection
                    </button>
                  ) : null}
                </p>
              ) : null}
            </div>
          ) : null}
          <UploadCard
            canScan={canScan}
            maxBytes={maxBytes}
            uploading={uploading}
            error={error}
            onUpload={onUpload}
            progress={progress}
          />
        </div>

        <aside className="space-y-6">
          <section className="card p-5">
            <h2 className="card-title">What happens next</h2>
            <ol className="mt-4 space-y-4">
              {STEPS.map((step, index) => {
                const Icon = step.icon
                return (
                  <li key={step.title} className="flex gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-secondary text-muted-foreground">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-foreground">
                        {index + 1}. {step.title}
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                        {step.text}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ol>
          </section>

          <section className="card p-5">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-foreground" aria-hidden="true" />
              <h2 className="card-title">Before you upload</h2>
            </div>
            <ul className="mt-3 space-y-2 text-[13px] leading-relaxed text-muted-foreground">
              <li className="flex gap-2">
                <span aria-hidden="true">·</span>
                <span>Use only authorised test APKs such as DIVA, InsecureBankv2 or OVAA.</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden="true">·</span>
                <span>
                  Do not upload real customer data, credentials or production payment apps.
                </span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden="true">·</span>
                <span>
                  Single .apk files only
                  {maxBytes !== null ? `, up to ${formatBytes(maxBytes)}` : ''}.
                </span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden="true">·</span>
                <span>Static analysis only — runtime behaviour is not observed.</span>
              </li>
            </ul>
            <p className="mt-4 border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
              The APK is never executed by PayShield. Scans are processed by the backend and stored
              for this workspace.
            </p>
          </section>
        </aside>
      </div>
    </div>
  )
}
