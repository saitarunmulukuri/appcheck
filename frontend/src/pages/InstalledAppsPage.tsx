import { InstalledAppsCard } from '@/components/InstalledAppsCard'
import { PageHeader } from '@/components/PageHeader'
import { hasAndroidPickers } from '@/lib/android'

export function InstalledAppsPage({ canScan = true }: { canScan?: boolean }) {
  const android = hasAndroidPickers()
  return (
    <div>
      <PageHeader
        title="Installed apps"
        description="Choose Android apps individually or select a group for static analysis."
        actions={
          <a href="#/upload" className="btn btn-secondary btn-sm">
            APK file scanning
          </a>
        }
      />
      {android ? (
        <>
          {!canScan ? (
            <p className="mb-4 border border-border p-3 text-sm" role="status">
              You can browse installed apps now. To submit scans,{' '}
              <a className="underline" href="#/settings">
                check the API connection and key in Settings
              </a>
              .
            </p>
          ) : null}
          <InstalledAppsCard canScan={canScan} />
        </>
      ) : (
        <section className="card p-5">
          <p className="mb-2 text-sm text-muted-foreground">
            Scanning apps installed on your device requires the AppCheck Android app (built from{' '}
            <code className="font-mono text-xs">android-native/</code>).
          </p>
          <p className="text-xs text-muted-foreground">
            In a desktop or mobile browser, use{' '}
            <a href="#/upload" className="underline">
              Upload APK
            </a>{' '}
            to analyse a standalone <code>.apk</code> file.
          </p>
        </section>
      )}
    </div>
  )
}
