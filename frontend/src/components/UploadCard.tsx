import { useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { FileText, UploadCloud } from 'lucide-react'

import { formatBytes } from '@/lib/format'

interface UploadCardProps {
  maxBytes: number | null
  uploading: boolean
  error: string
  onUpload: (file: File) => Promise<boolean>
}

export function UploadCard({ maxBytes, uploading, error, onUpload }: UploadCardProps) {
  const [file, setFile] = useState<File | null>(null)
  const [localError, setLocalError] = useState('')
  const input = useRef<HTMLInputElement>(null)

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0] ?? null
    setLocalError('')
    if (chosen && !chosen.name.toLowerCase().endsWith('.apk')) {
      setFile(null)
      setLocalError('Only single .apk files are supported.')
      return
    }
    setFile(chosen)
  }

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!file) {
      setLocalError('Choose an APK file first.')
      return
    }
    const success = await onUpload(file)
    if (success) {
      setFile(null)
      if (input.current) {
        input.current.value = ''
      }
    }
  }

  const shownError = localError || error

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
      <h2 className="mb-4 text-lg font-semibold">Upload APK for Analysis</h2>
      <form onSubmit={onSubmit} className="space-y-4">
        <label
          htmlFor="apk-file"
          className="flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-secondary/60 p-6 text-center"
        >
          <UploadCloud className="h-9 w-9 text-primary" aria-hidden="true" />
          <span className="text-sm font-medium">Tap to choose an APK</span>
          <span className="text-xs text-muted-foreground">Single .apk file only</span>
          <input
            ref={input}
            id="apk-file"
            type="file"
            accept=".apk"
            aria-label="APK file"
            onChange={onChange}
            className="sr-only"
          />
        </label>

        {file ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3">
            <FileText className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{file.name}</p>
              <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
            </div>
            <span className="rounded-full border border-green-300 bg-green-100 px-3 py-1 text-xs font-medium text-green-700">
              Ready to analyse
            </span>
          </div>
        ) : null}

        <button
          type="submit"
          disabled={!file || uploading}
          className="min-h-11 w-full rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50 sm:w-auto"
        >
          {uploading ? 'Uploading...' : 'Start analysis'}
        </button>

        <p className="text-xs text-muted-foreground">
          Static analysis only. Max {maxBytes !== null ? formatBytes(maxBytes) : '...'}
        </p>
        {shownError ? <p className="break-words text-sm text-destructive">{shownError}</p> : null}
      </form>
    </section>
  )
}
