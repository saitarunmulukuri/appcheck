import { useEffect, useState } from 'react'
import { MessageCircle, Sparkles } from 'lucide-react'
import {
  askAssistantStream,
  errorMessage,
  getAssistantStatus,
  getStoredApiKey,
  type AssistantStatus,
} from '@/lib/api'

const SCAN_PROMPTS = [
  'What should I fix first?',
  'Explain High risks simply',
  'Give a step-by-step action plan',
]

const PERMISSION_PROMPTS = [
  'Which permissions are riskiest?',
  'Explain these permissions simply',
  'What should I turn off in Android settings?',
]

interface AssistantProps {
  scanId?: string
  permissions?: string[]
  variant?: 'default' | 'phone'
}

export function Assistant({ scanId, permissions, variant = 'default' }: AssistantProps) {
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState<AssistantStatus | null>(null)
  const [messages, update] = useState<{ question: string; answer: string; scope: string }[]>([])

  useEffect(() => {
    if (!scanId && !getStoredApiKey()) {
      setStatus(null)
      return
    }
    let cancelled = false
    void getAssistantStatus()
      .then((res) => {
        if (!cancelled) setStatus(res)
      })
      .catch(() => {
        if (!cancelled) setStatus(null)
      })
    return () => {
      cancelled = true
    }
  }, [scanId])

  async function send(preset?: string) {
    const q = (preset ?? question).trim()
    if (!q || busy) return
    setBusy(true)
    setError('')
    const id = Date.now()
    let hasStreamed = false
    update((prev) => [...prev.slice(-4), { question: q, answer: '', scope: 'Generating…' }])
    if (!preset) setQuestion('')
    try {
      const reply = await askAssistantStream(q, scanId, permissions, (chunk) => {
        hasStreamed = true
        update((prev) =>
          prev.map((m, i) =>
            i === prev.length - 1 ? { ...m, answer: m.answer + chunk, scope: 'Writing…' } : m,
          ),
        )
      })
      update((prev) =>
        prev.map((m, i) =>
          i === prev.length - 1
            ? { question: q, answer: reply.answer, scope: reply.scope }
            : m,
        ),
      )
    } catch (e) {
      if (!hasStreamed) {
        update((prev) => prev.slice(0, -1))
      } else {
        update((prev) =>
          prev.map((m, i) =>
            i === prev.length - 1 ? { ...m, scope: `Stopped (${id % 1000})` } : m,
          ),
        )
      }
      setError(
        errorMessage(
          e,
          'Assistant unavailable. Start Ollama or check your server connection in Settings.',
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  const prompts = scanId ? SCAN_PROMPTS : PERMISSION_PROMPTS
  const isPhone = variant === 'phone'
  const ready = Boolean(status?.available && status.model_installed)

  return (
    <section
      className={
        (isPhone ? 'paper assistant-card ' : 'card p-4 review space-y-3 ') +
        (!messages.length ? 'print:hidden' : '')
      }
    >
      <div className={isPhone ? 'assistant-head' : 'flex flex-wrap items-center justify-between gap-2'}>
        <h2 className={isPhone ? 'assistant-title' : 'flex items-center gap-2'}>
          {isPhone ? <Sparkles size={18} /> : <MessageCircle size={20} />}
          AI Assistant
        </h2>
        {status ? (
          <span className={isPhone ? `assistant-pill ${ready ? 'ok' : 'off'}` : 'badge border-border bg-secondary text-xs text-foreground'}>
            {ready ? `Ollama · ${status.model}` : 'Ollama offline'}
          </span>
        ) : null}
      </div>

      <p className={isPhone ? 'assistant-note' : 'text-xs text-muted-foreground print:hidden'}>
        {scanId
          ? 'Get guided, plain-English explanations and fix priorities from Ollama based on your completed scan.'
          : 'Get plain-English privacy guidance from Ollama based on the selected app permissions.'}
      </p>

      {status && !ready ? (
        <p className={isPhone ? 'assistant-hint' : 'text-xs text-muted-foreground'} role="status">
          {status.message}
        </p>
      ) : null}

      <div className={isPhone ? 'assistant-chips print:hidden' : 'flex flex-wrap gap-2 print:hidden'}>
        {prompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={busy}
            className={isPhone ? 'assistant-chip' : 'btn btn-secondary btn-sm text-xs'}
            onClick={() => void send(prompt)}
          >
            {prompt}
          </button>
        ))}
      </div>

      {messages.map((m, index) => (
        <div className={isPhone ? 'assistant-msg' : 'space-y-1.5 border-t border-border pt-3'} key={index}>
          <strong>{m.question}</strong>
          <p className="whitespace-pre-wrap">{m.answer || 'Thinking…'}</p>
          <small>AI guidance · {m.scope}</small>
        </div>
      ))}

      <form
        className={isPhone ? 'assistant-form print:hidden' : 'space-y-2 print:hidden'}
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <textarea
          className={isPhone ? 'assistant-input' : 'input py-3'}
          aria-label="Question about this report"
          placeholder="Ask anything about these findings..."
          maxLength={400}
          rows={isPhone ? 2 : 3}
          value={question}
          disabled={busy}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button
          type="submit"
          className={isPhone ? 'solid' : 'btn btn-primary'}
          disabled={busy || !question.trim()}
        >
          {busy ? 'Thinking…' : 'Ask AI Assistant'}
        </button>
        {error ? (
          <p role="alert" className={isPhone ? 'assistant-error' : 'text-xs text-foreground'}>
            {error}
          </p>
        ) : null}
      </form>
    </section>
  )
}
