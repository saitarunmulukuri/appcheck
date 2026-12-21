import { useRef, useState } from 'react'
import type { ChangeEvent, DragEvent, FormEvent } from 'react'
import { CheckCircle2, FileText, UploadCloud, X } from 'lucide-react'

import { chooseAndroidApk, hasAndroidPickers } from '@/lib/android'
import { errorMessage } from '@/lib/api'
import { formatBytes } from '@/lib/format'

interface UploadCardProps {
  maxBytes: number | null
  uploading: boolean
  error: string
  onUpload: (file: File) => Promise<boolean>
  progress?: number | null
}

export function UploadCard({
  maxBytes,
  uploading,
  error,
  onUpload,
  progress = null,
}: UploadCardProps) {
  const [file, setFile] = useState<File | null>(null)
  const [localError, setLocalError] = useState('')
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const android = hasAndroidPickers()
  const [picking, setPicking] = useState(false)

  const validateAndSet = (chosen: File | null) => {
    setLocalError('')
    if (!chosen) {
      setFile(null)
      return
    }
    if (!chosen.name.toLowerCase().endsWith('.apk')) {
      setFile(null)
      setLocalError('Only single .apk files are supported.')
      return
    }
    if (chosen.size === 0) {
      setFile(null)
      setLocalError('This file is empty. Choose a non-empty APK.')
      return
    }
    if (maxBytes !== null && chosen.size > maxBytes) {
      setFile(null)
      setLocalError(`This file is larger than the ${formatBytes(maxBytes)} limit.`)
      return
    }
    setFile(chosen)
  }

  const pick = async (source: 'installed' | 'files') => {
    setPicking(true)
    setLocalError('')
    try {
      const chosen = await chooseAndroidApk(source)
      if (chosen) validateAndSet(chosen)
    } catch (err) {
      setLocalError(errorMessage(err, 'Could not select an APK.'))
    } finally {
      setPicking(false)
    }
  }

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    validateAndSet(event.target.files?.[0] ?? null)
  }

  const onDragOver = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault()
    if (!uploading) {
      setDragging(true)
    }
  }

  const onDragLeave = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault()
    setDragging(false)
  }

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault()
    setDragging(false)
    if (uploading) {
      return
    }
    const dropped = event.dataTransfer?.files?.[0] ?? null
    if (dropped) {
      validateAndSet(dropped)
    }
  }

  const clearFile = () => {
    setFile(null)
    setLocalError('')
    if (input.current) {
      input.current.value = ''
    }
  }

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!file) {
      setLocalError('Choose an APK file first.')
      return
    }
    if (uploading) {
      return
    }
    const success = await onUpload(file)
    if (success) {
      setFile(null)
      setLocalError('')
      if (input.current) {
        input.current.value = ''
      }
    }
  }

  const shownError = localError || error
  const limitLabel = maxBytes !== null ? formatBytes(maxBytes) : '...'

  return (
    <section className="card p-5 sm:p-6">
      <div className="mb-4">
        <h2 className="card-title text-base">Upload APK for Analysis</h2>
        <p className="card-description">
          Choose an authorised Android test build. The file is validated and stored privately before
          the static scan starts.
        </p>
      </div>

      <form onSubmit={(event) => void onSubmit(event)} className="space-y-4">
        {android ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={uploading || picking}
              onClick={() => void pick('installed')}
            >
              Installed apps
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={uploading || picking}
              onClick={() => void pick('files')}
            >
              APK files
            </button>
          </div>
        ) : (
          <label
            htmlFor="apk-file"
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            className={`flex min-h-44 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed px-4 py-7 text-center transition-colors focus-within:ring-2 focus-within:ring-primary/30 ${
              dragging
                ? 'border-primary bg-primary/[0.04]'
                : 'border-input bg-secondary/50 hover:border-primary/50 hover:bg-secondary/80'
            } ${uploading ? 'pointer-events-none opacity-70' : ''}`}
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-md border border-border bg-card text-primary">
              <UploadCloud className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-sm font-medium text-foreground">
              {dragging ? 'Drop the APK to select it' : 'Drag an APK here, or tap to choose a file'}
            </span>
            <span className="text-xs text-muted-foreground">
              Single .apk file only · tested with authorised builds (DIVA, InsecureBankv2, OVAA)
            </span>
            <input
              ref={input}
              id="apk-file"
              type="file"
              accept=".apk"
              aria-label="APK file"
              onChange={onChange}
              disabled={uploading}
              className="sr-only"
            />
          </label>
        )}

        {file ? (
          <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-secondary/40 p-3">
            <FileText className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{file.name}</p>
              <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
            </div>
            <span className="badge border-foreground/40 bg-secondary text-foreground">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Ready to analyse
            </span>
            {!uploading ? (
              <button
                type="button"
                onClick={clearFile}
                aria-label="Remove chosen file"
                className="btn btn-ghost btn-sm px-2"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : null}

        {uploading ? (
          <div className="space-y-1.5">
            <div
              role="progressbar"
              aria-label="Upload progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress ?? undefined}
              className="h-2 w-full overflow-hidden rounded-full bg-secondary"
            >
              <div
                className={`h-full rounded-full bg-primary transition-[width] duration-200 ${
                  progress === null ? 'w-1/3 animate-pulse' : ''
                }`}
                style={progress !== null ? { width: `${Math.max(4, progress)}%` } : undefined}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {progress !== null ? `Uploading ${progress}%` : 'Uploading the APK...'}
            </p>
          </div>
        ) : null}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="submit"
            disabled={!file || uploading}
            className="btn btn-primary w-full sm:w-auto"
          >
            {uploading ? 'Uploading...' : 'Start analysis'}
          </button>
          <p className="text-xs text-muted-foreground">Static analysis only. Max {limitLabel}</p>
        </div>

        {shownError ? (
          <p role="alert" className="break-words text-sm text-destructive">
            {shownError}
          </p>
        ) : null}
      </form>
    </section>
  )
}
