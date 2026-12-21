import { useCallback, useEffect, useState } from 'react'

import { AppsList } from '@/components/AppsList'
import { PageHeader } from '@/components/PageHeader'
import { ErrorNotice, LoadingState } from '@/components/States'
import { type Scan, deleteScan, errorMessage, listScans } from '@/lib/api'
import { navigate } from '@/lib/router'

interface AppsPageProps {
  uploading: boolean
  onUpload: (file: File) => Promise<boolean>
}

async function fetchAllScans(): Promise<Scan[]> {
  const first = await listScans({ page: 1, pageSize: 100 })
  const items = [...first.items]
  let page = 2
  while (items.length < first.total) {
    const next = await listScans({ page, pageSize: 100 })
    if (next.items.length === 0) {
      break
    }
    items.push(...next.items)
    page += 1
  }
  return items
}

export function AppsPage({ uploading, onUpload }: AppsPageProps) {
  const [scans, setScans] = useState<Scan[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setScans(await fetchAllScans())
    } catch (err) {
      setError(errorMessage(err, 'Could not load applications.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const onDelete = async (scanId: string) => {
    if (!window.confirm('Remove this scan, its APK and its report?')) {
      return
    }
    setError('')
    try {
      await deleteScan(scanId)
      await load()
    } catch (err) {
      setError(errorMessage(err, 'Could not remove the scan.'))
    }
  }

  const onOpen = (scanId: string) => {
    navigate(`/scans/${scanId}`)
  }

  return (
    <div>
      <PageHeader
        title="Apps"
        description="Applications grouped by package name. Each card opens the latest scan; earlier scans stay in scan history."
        actions={
          <a href="#/scans" className="btn btn-secondary btn-sm">
            Scan history
          </a>
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorNotice message={error} onRetry={() => void load()} />
        </div>
      ) : null}

      {loading && scans.length === 0 ? (
        <LoadingState label="Loading applications..." />
      ) : (
        <AppsList
          scans={scans}
          uploading={uploading}
          onOpen={onOpen}
          onUpload={onUpload}
          onDelete={(scanId) => void onDelete(scanId)}
        />
      )}
    </div>
  )
}
