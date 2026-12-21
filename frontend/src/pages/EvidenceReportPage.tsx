import { useEffect, useRef, useState } from 'react'
import { Download, ExternalLink, FileX2, Hourglass, Printer } from 'lucide-react'

import { PageHeader } from '@/components/PageHeader'
import { EmptyState, ErrorBanner, ErrorNotice, LoadingState } from '@/components/States'
import {
  ApiError,
  type Evidence,
  errorMessage,
  getEvidence,
  getEvidenceReportHtml,
  getEvidenceReportJson,
} from '@/lib/api'
import { formatDateTime, pluralize } from '@/lib/format'

export function EvidenceReportPage({ evidenceId }: { evidenceId: string }) {
  const [html, setHtml] = useState('')
  const [evidence, setEvidence] = useState<Evidence | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [errorStatus, setErrorStatus] = useState<number | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [actionError, setActionError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const iframeRef = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    setErrorStatus(null)
    setHtml('')
    setEvidence(null)
    Promise.allSettled([getEvidenceReportHtml(evidenceId), getEvidence(evidenceId)]).then(
      ([htmlResult, evidenceResult]) => {
        if (cancelled) {
          return
        }
        if (evidenceResult.status === 'fulfilled') {
          setEvidence(evidenceResult.value)
        }
        if (htmlResult.status === 'fulfilled') {
          setHtml(htmlResult.value)
        } else {
          const reason = htmlResult.reason
          setErrorStatus(reason instanceof ApiError ? reason.status : null)
          setError(errorMessage(reason, 'Could not load the forensic report.'))
        }
        setLoading(false)
      },
    )
    return () => {
      cancelled = true
    }
  }, [evidenceId, reloadKey])

  const fileBase = (evidence?.original_filename ?? 'evidence').replace(/\.csv$/i, '')

  const onPrint = () => {
    const frame = iframeRef.current
    if (frame?.contentWindow) {
      try {
        frame.contentWindow.focus()
        frame.contentWindow.print()
        return
      } catch {
        // Fall through to printing the current page if the frame cannot be scripted.
      }
    }
    window.print()
  }

  const onOpenTab = () => {
    if (!html) {
      return
    }
    const blob = new Blob([html], { type: 'text/html' })
    const url = URL.createObjectURL(blob)
    const opened = window.open(url, '_blank')
    if (!opened) {
      URL.revokeObjectURL(url)
      setActionError('The browser blocked the new tab. Allow pop-ups for this page and try again.')
      return
    }
    opened.opener = null
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  const onDownloadJson = async () => {
    setActionError('')
    setDownloading(true)
    try {
      const data = await getEvidenceReportJson(evidenceId)
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${fileBase}-forensic-report.json`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      setActionError(errorMessage(err, 'Could not download the report data.'))
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div>
      <PageHeader
        back={{ href: `/evidence/${evidenceId}`, label: 'Back to import' }}
        title="Forensic report"
        description={
          evidence
            ? `${evidence.original_filename} · ${evidence.row_count ?? 0} ${pluralize(
                evidence.row_count ?? 0,
                'row',
              )} · added ${formatDateTime(evidence.created_at)}`
            : 'Printable transaction-evidence report.'
        }
        actions={
          html ? (
            <>
              <button type="button" onClick={onPrint} className="btn btn-primary btn-sm">
                <Printer className="h-4 w-4" aria-hidden="true" />
                Print / Save as PDF
              </button>
              <button type="button" onClick={onOpenTab} className="btn btn-secondary btn-sm">
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                Open in new tab
              </button>
              <button
                type="button"
                onClick={() => void onDownloadJson()}
                disabled={downloading}
                className="btn btn-secondary btn-sm"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {downloading ? 'Preparing...' : 'Download JSON'}
              </button>
            </>
          ) : null
        }
      />

      {actionError ? (
        <div className="mb-4">
          <ErrorBanner message={actionError} onDismiss={() => setActionError('')} />
        </div>
      ) : null}

      {loading ? <LoadingState label="Loading forensic report..." /> : null}

      {!loading && error ? (
        errorStatus === 409 ? (
          <EmptyState
            icon={<Hourglass className="h-5 w-5" aria-hidden="true" />}
            title="Report not ready yet"
            description="The forensic report becomes available after the statement import finishes parsing."
            action={
              <>
                <a href={`#/evidence/${evidenceId}`} className="btn btn-primary btn-sm">
                  Back to import
                </a>
                <button
                  type="button"
                  onClick={() => setReloadKey((key) => key + 1)}
                  className="btn btn-secondary btn-sm"
                >
                  Refresh
                </button>
              </>
            }
          />
        ) : errorStatus === 404 ? (
          <EmptyState
            icon={<FileX2 className="h-5 w-5" aria-hidden="true" />}
            title="Report not found"
            description="This statement import does not exist or was removed."
            action={
              <a href="#/evidence" className="btn btn-secondary btn-sm">
                Transaction evidence
              </a>
            }
          />
        ) : (
          <ErrorNotice message={error} onRetry={() => setReloadKey((key) => key + 1)} />
        )
      ) : null}

      {!loading && html ? (
        <>
          <div className="overflow-hidden rounded-md border border-border bg-white print:border-0">
            <iframe
              ref={iframeRef}
              title="Forensic report"
              srcDoc={html}
              className="block h-[78vh] min-h-[520px] w-full border-0 bg-white"
            />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            Generated from the stored evidence file for this import. Indicators are for human review
            and are not independently verified as court-admissible evidence.
          </p>
        </>
      ) : null}
    </div>
  )
}
