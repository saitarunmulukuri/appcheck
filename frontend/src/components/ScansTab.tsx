import { StatusBadge } from '@/components/StatusBadge'
import type { Scan } from '@/lib/api'

interface ScansTabProps {
  scans: Scan[]
  onOpen: (scanId: string) => void
  onDelete: (scanId: string) => void
}

export function ScansTab({ scans, onOpen, onDelete }: ScansTabProps) {
  if (scans.length === 0) {
    return (
      <section className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground shadow-sm">
        No scans yet. Upload an APK on the Dashboard.
      </section>
    )
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
      <h2 className="mb-4 text-lg font-semibold">All scans</h2>

      <ul className="space-y-3 md:hidden">
        {scans.map((scan) => (
          <li key={scan.scan_id} className="rounded-xl border border-border p-4">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <StatusBadge status={scan.status} />
              <span className="text-xs text-muted-foreground">
                {scan.application_name ?? 'unknown app'}
              </span>
            </div>
            <button onClick={() => onOpen(scan.scan_id)} className="min-h-11 w-full text-left">
              <p className="break-words font-medium">{scan.filename}</p>
              <p className="text-xs text-muted-foreground">
                version {scan.version_name ?? 'unknown'}
                {scan.version_code !== null ? ` (${scan.version_code})` : ''}
              </p>
            </button>
            <button
              onClick={() => onDelete(scan.scan_id)}
              className="mt-2 min-h-11 rounded-md border border-red-300 px-4 text-xs font-medium text-red-700"
            >
              Remove
            </button>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-2 pr-3">File</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 pr-3">App</th>
              <th className="py-2 pr-3">Version</th>
              <th className="py-2"></th>
            </tr>
          </thead>
          <tbody>
            {scans.map((scan) => (
              <tr key={scan.scan_id} className="border-t border-border">
                <td className="break-words py-2 pr-3">{scan.filename}</td>
                <td className="py-2 pr-3">
                  <StatusBadge status={scan.status} />
                </td>
                <td className="py-2 pr-3">{scan.application_name ?? 'unknown'}</td>
                <td className="py-2 pr-3">
                  {scan.version_name ?? 'unknown'}
                  {scan.version_code !== null ? ` (${scan.version_code})` : ''}
                </td>
                <td className="py-2 text-right">
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => onOpen(scan.scan_id)}
                      className="min-h-11 rounded-md border border-border px-4 text-xs"
                    >
                      Open
                    </button>
                    <button
                      onClick={() => onDelete(scan.scan_id)}
                      className="min-h-11 rounded-md border border-red-300 px-4 text-xs font-medium text-red-700"
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
