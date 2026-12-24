import { useState } from 'react'
import { askAssistant, errorMessage } from '@/lib/api'
import { MessageCircle } from 'lucide-react'

export function Assistant({ scanId, permissions }: { scanId?: string; permissions?: string[] }) {
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [messages, update] = useState<{ question: string; answer: string; scope: string }[]>([])
  async function send() {
    const q = question.trim()
    if (!q || busy) return
    setBusy(true)
    setError('')
    try {
      const reply = await askAssistant(q, scanId, permissions)
      update((prev) => [...prev.slice(-4), { question: q, ...reply }])
      setQuestion('')
    } catch (e) {
      setError(errorMessage(e, 'Assistant unavailable. Check your server connection.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className={'card p-4 review space-y-3 ' + (!messages.length ? 'print:hidden' : '')}>
      <h2 className="flex items-center gap-2">
        <MessageCircle size={20} />
        Ask AppCheck
      </h2>
      <p className="text-xs text-muted-foreground print:hidden">
        Send your question and {scanId ? 'scan ID' : 'matching permission names'} to your AppCheck
        server for Ollama guidance. Check answers against the report. Each question is independent.
      </p>
      {messages.map((m, index) => (
        <div className="space-y-2" key={index}>
          <strong>{m.question}</strong>
          <p className="whitespace-pre-wrap">{m.answer}</p>
          <small>AI guidance · {m.scope}</small>
        </div>
      ))}
      <form
        className="space-y-2 print:hidden"
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <textarea
          className="input py-3"
          aria-label="Question about this report"
          placeholder="Which risks should I review first?"
          maxLength={400}
          value={question}
          disabled={busy}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button className="btn btn-primary" disabled={busy || !question.trim()}>
          {busy ? 'Reviewing…' : 'Ask Ollama'}
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
    </section>
  )
}
