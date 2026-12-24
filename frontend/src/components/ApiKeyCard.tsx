import { useRef, useState } from 'react'
import type { ChangeEvent, ClipboardEvent, FormEvent } from 'react'
import { Check, Eye, EyeOff, KeyRound, Loader2, Upload } from 'lucide-react'

import { ApiError, errorMessage, getStoredApiKey, storeApiKey, validateApiKey } from '@/lib/api'
import { hasAndroidPickers } from '@/lib/android'
import { extractApiKey } from '@/lib/env'

interface ApiKeyCardProps {
  onSaved?: () => void
  compact?: boolean
}

type Status = 'idle' | 'checking' | 'saved' | 'cleared'

function describeKeyError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return 'The API rejected this key (401). Check the value and try again.'
    }
    if (error.status === 0) {
      return error.message
    }
    return error.message
  }
  return errorMessage(error, 'The key could not be validated.')
}

/** File.text() is missing in some WebViews; fall back to FileReader. */
async function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text()
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file.'))
    reader.readAsText(file)
  })
}

export function ApiKeyCard({ onSaved, compact = false }: ApiKeyCardProps) {
  const android = hasAndroidPickers()
  const [value, setValue] = useState('')
  const [visible, setVisible] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [source, setSource] = useState('')
  const [error, setError] = useState('')
  const [hasStoredKey, setHasStoredKey] = useState(() => Boolean(getStoredApiKey()))
  const fileInput = useRef<HTMLInputElement>(null)

  const checking = status === 'checking'

  const saveCandidate = async (raw: string, origin: string) => {
    const candidate = extractApiKey(raw)
    if (!candidate) {
      setStatus('idle')
      setError(
        'No API key found. Paste the key itself, or a .env containing APPCHECK_API_KEY (PAYSHIELD_API_KEY or VITE_API_KEY are also accepted).',
      )
      return
    }
    setStatus('checking')
    setError('')
    try {
      await validateApiKey(candidate.key)
    } catch (err) {
      setStatus('idle')
      setError(describeKeyError(err))
      return
    }
    if (!storeApiKey(candidate.key)) {
      setStatus('idle')
      setError(
        'The key was accepted but could not be saved: local storage is unavailable in this browser.',
      )
      return
    }
    setValue('')
    setSource(origin || candidate.source)
    setHasStoredKey(true)
    setStatus('saved')
    onSaved?.()
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (checking) {
      return
    }
    void saveCandidate(value, '')
  }

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData('text')
    if (
      !/[\r\n]/.test(text) &&
      !/APPCHECK_API_KEY|PAYSHIELD_API_KEY|VITE_API_KEY|API_KEY/.test(text)
    ) {
      return
    }
    const candidate = extractApiKey(text)
    if (candidate) {
      event.preventDefault()
      setValue(candidate.key)
      setSource(candidate.source)
      setError('')
      setStatus('idle')
    }
  }

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) {
      return
    }
    const text = await readFileText(file)
    await saveCandidate(text, `${file.name}`)
  }

  const onClear = () => {
    storeApiKey('')
    setValue('')
    setSource('')
    setError('')
    setHasStoredKey(false)
    setStatus('cleared')
    onSaved?.()
  }

  return (
    <section className={`card ${compact ? 'p-4 sm:p-5' : 'p-5 sm:p-6'}`}>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4" aria-hidden="true" />
          <h2 className="card-title">API access key</h2>
        </div>
        {hasStoredKey ? (
          <span className="badge border-border bg-secondary text-foreground">Stored</span>
        ) : null}
      </div>
      <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
        Needed when the backend requires the shared key. Paste the key or a <code>.env</code>{' '}
        file&apos;s contents - it is stored only in this browser (localStorage) and sent as the{' '}
        <span className="font-mono text-xs">X-API-Key</span> header.
      </p>
      <form onSubmit={onSubmit} className="space-y-3">
        <div>
          <label htmlFor="api-key-input" className="label">
            API key
          </label>
          <div className="relative">
            <input
              id="api-key-input"
              type={visible && !android ? 'text' : 'password'}
              value={value}
              onChange={(event) => {
                setValue(event.target.value)
                setSource('')
                setStatus('idle')
                setError('')
              }}
              onPaste={onPaste}
              placeholder="Paste the shared key or .env contents"
              autoComplete="off"
              spellCheck={false}
              className="input pr-12 font-mono text-[13px]"
            />
            {!android && (
              <button
                type="button"
                onClick={() => setVisible((current) => !current)}
                aria-label={visible ? 'Hide API key' : 'Show API key'}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                {visible ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
            Accepts a bare key or a .env with <span className="font-mono">APPCHECK_API_KEY</span>{' '}
            (or <span className="font-mono">VITE_API_KEY</span>). Quotes, comments, CRLF and an{' '}
            <span className="font-mono">export</span> prefix are handled.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={checking}
            className="btn btn-secondary btn-sm"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Import .env
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".env,.txt,text/plain"
            onChange={(event) => void onFile(event)}
            aria-label="Import .env file"
            className="sr-only"
            tabIndex={-1}
          />
          {source ? (
            <span className="font-mono text-[11px] text-muted-foreground">source: {source}</span>
          ) : null}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <button type="submit" disabled={checking} className="btn btn-primary w-full sm:w-auto">
            {checking ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {checking ? 'Checking key...' : 'Save key'}
          </button>
          {hasStoredKey ? (
            <button
              type="button"
              onClick={onClear}
              disabled={checking}
              className="btn btn-secondary w-full sm:w-auto"
            >
              Clear key
            </button>
          ) : null}
        </div>
      </form>

      {checking ? (
        <p className="mt-3 font-mono text-xs text-muted-foreground" role="status">
          Validating the key against the API...
        </p>
      ) : null}
      {status === 'saved' ? (
        <p
          className="mt-3 flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.06em] text-foreground"
          role="status"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          Key accepted and saved in this browser.
        </p>
      ) : null}
      {status === 'cleared' ? (
        <p className="mt-3 font-mono text-xs text-muted-foreground" role="status">
          Key removed from this browser.
        </p>
      ) : null}
      {status === 'idle' && hasStoredKey && !error ? (
        <p className="mt-3 font-mono text-xs text-muted-foreground">
          A key is stored in this browser.
        </p>
      ) : null}
      {error ? (
        <p
          className="mt-3 border-l-2 border-foreground pl-2.5 text-sm text-foreground"
          role="alert"
        >
          {error}
        </p>
      ) : null}
      <p className="mt-4 border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
        This is one shared key for the demo, not individual accounts: anyone with it can see or
        delete anyone else&apos;s scan data. Use authorised Android APKs only.
      </p>
    </section>
  )
}
