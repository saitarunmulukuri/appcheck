import { useCallback, useEffect, useRef, useState } from 'react'

import { StatusBadge } from '@/components/StatusBadge'
import { type Scan, listScans, uploadApk } from '@/lib/api'

interface HomePageProps {
  onOpen: (scanId: string) => void
}

export function HomePage({ onOpen }: HomePageProps) {
  const [scans, setScans] = useState<Scan[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [uploading, setUploading] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const refresh = useCallback(async () => {
    try {
      setScans((await listScans()).items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load scans')
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const onUpload = async (event: React.FormEvent) => {
    event.preventDefault()
    const file = fileInput.current?.files?.[0]
    if (!file) {
      setError('Choose an APK file first.')
      return
    }
    if (!file.name.toLowerCase().endsWith('.apk')) {
      setError('Only single .apk files are supported.')
      return
    }
    setUploading(true)
    setError('')
    setNotice('')
    try {
      const scan = await uploadApk(file)
      setNotice(`Uploaded ${scan.filename} - SHA-256 ${scan.sha256.slice(0, 16)}...`)
      if (fileInput.current) {
        fileInput.current.value = ''
      }
      await refresh()
      onOpen(scan.scan_id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="mb-3 text-lg font-medium">Upload an APK</h2>
        <form onSubmit={onUpload} className="space-y-3">
          <input
            ref={fileInput}
            type="file"
            accept=".apk"
            aria-label="APK file"
            className="block w-full text-sm text-muted-foreground file:mr-3 file:min-h-11 file:rounded-md file:border file:border-border file:bg-secondary file:px-4 file:text-sm file:text-secondary-foreground"
          />
          <button
            type="submit"
            disabled={uploading}
            className="min-h-11 w-full rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50 sm:w-auto"
          >
            {uploading ? 'Uploading...' : 'Upload and scan'}
          </button>
        </form>
        {notice ? <p className="mt-3 break-words text-sm text-emerald-300">{notice}</p> : null}
        {error ? <p className="mt-3 break-words text-sm text-red-300">{error}</p> : null}
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="mb-3 text-lg font-medium">Scans</h2>
        {scans.length === 0 ? (
          <p className="text-sm text-muted-foreground">No scans yet.</p>
        ) : (
          <>
            <ul className="space-y-3 md:hidden">
              {scans.map((scan) => (
                <li key={scan.scan_id}>
                  <button
                    onClick={() => onOpen(scan.scan_id)}
                    className="min-h-11 w-full rounded-xl border border-border p-4 text-left"
                  >
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <StatusBadge status={scan.status} />
                      <span className="text-xs text-muted-foreground">
                        {scan.application_name ?? 'unknown app'}
                      </span>
                    </div>
                    <p className="break-words font-medium">{scan.filename}</p>
                    <p className="text-xs text-muted-foreground">
                      version {scan.version_name ?? 'unknown'}
                      {scan.version_code !== null ? ` (${scan.version_code})` : ''}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="py-2">File</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">App</th>
                    <th className="py-2">Version</th>
                    <th className="py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {scans.map((scan) => (
                    <tr key={scan.scan_id} className="border-t border-border">
                      <td className="py-2 break-words">{scan.filename}</td>
                      <td className="py-2">
                        <StatusBadge status={scan.status} />
                      </td>
                      <td className="py-2">{scan.application_name ?? 'unknown'}</td>
                      <td className="py-2">
                        {scan.version_name ?? 'unknown'}
                        {scan.version_code !== null ? ` (${scan.version_code})` : ''}
                      </td>
                      <td className="py-2 text-right">
                        <button
                          onClick={() => onOpen(scan.scan_id)}
                          className="min-h-11 rounded-md border border-border px-4 text-xs"
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
