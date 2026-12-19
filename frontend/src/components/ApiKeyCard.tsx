import { useState } from 'react'
import type { FormEvent } from 'react'

import { getStoredApiKey, storeApiKey } from '@/lib/api'

export function ApiKeyCard() {
  const [value, setValue] = useState(getStoredApiKey())
  const [saved, setSaved] = useState(false)

  const onSave = (event: FormEvent) => {
    event.preventDefault()
    storeApiKey(value.trim())
    setSaved(true)
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
      <h2 className="mb-1 text-lg font-semibold">API access key</h2>
      <p className="mb-3 text-sm text-muted-foreground">
        Needed when the backend requires a shared key. It is stored only in this browser
        (localStorage) and sent as the <span className="font-mono">X-API-Key</span> header.
      </p>
      <form onSubmit={onSave} className="flex flex-col gap-3 sm:flex-row">
        <input
          type="password"
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
            setSaved(false)
          }}
          aria-label="API key"
          placeholder="Paste the shared key"
          className="min-h-11 flex-1 rounded-md border border-border bg-background px-3"
        />
        <button
          type="submit"
          className="min-h-11 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          Save key
        </button>
      </form>
      {saved ? <p className="mt-2 text-sm text-green-700">Key saved in this browser.</p> : null}
      <p className="mt-3 text-xs text-muted-foreground">
        This is one shared key for the demo, not individual accounts: anyone with it can see or
        delete anyone else's test data. Use synthetic statements only.
      </p>
    </section>
  )
}
