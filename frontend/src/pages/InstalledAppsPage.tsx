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
          <p className="mb-4 text-sm text-muted-foreground">
            Scanning apps installed on your phone needs the PayShield Android app.
          </p>
          <a className="btn btn-primary" href="https://payshield-native-download.vercel.app/">
            Get the Android app
          </a>
        </section>
      )}
    </div>
  )
}
