import { useEffect, useState } from 'react'

interface TerminalLineProps {
  /** The command to type out, without the prompt. */
  text: string
  className?: string
}

/** Types a command once with a blinking block cursor; static when motion is reduced. */
export function TerminalLine({ text, className = '' }: TerminalLineProps) {
  const [shown, setShown] = useState(0)

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setShown(text.length)
      return
    }
    setShown(0)
    const timer = window.setInterval(() => {
      setShown((current) => {
        if (current >= text.length) {
          window.clearInterval(timer)
          return current
        }
        return current + 1
      })
    }, 32)
    return () => window.clearInterval(timer)
  }, [text])

  return (
    <p className={`terminal-line flex min-w-0 items-center gap-2 ${className}`}>
      <span aria-hidden="true" className="text-foreground">
        $
      </span>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="min-w-0 truncate">
        {text.slice(0, shown)}
      </span>
      <span className="terminal-cursor shrink-0" aria-hidden="true" />
    </p>
  )
}
