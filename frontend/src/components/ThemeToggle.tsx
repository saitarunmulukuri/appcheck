import { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'

import { type Theme, applyTheme, currentTheme, storeTheme } from '@/lib/theme'

interface ThemeToggleProps {
  /** "sidebar" keeps the control readable on the always-dark navigation rail. */
  variant?: 'default' | 'sidebar'
  showLabel?: boolean
  className?: string
}

export function ThemeToggle({
  variant = 'default',
  showLabel = false,
  className = '',
}: ThemeToggleProps) {
  const [theme, setTheme] = useState<Theme>(() => currentTheme())

  useEffect(() => {
    const root = document.documentElement
    root.classList.add('theme-switching')
    applyTheme(theme)
    storeTheme(theme)
    const timer = window.setTimeout(() => root.classList.remove('theme-switching'), 260)
    return () => window.clearTimeout(timer)
  }, [theme])

  const next = theme === 'dark' ? 'light' : 'dark'
  const tone =
    variant === 'sidebar'
      ? 'text-slate-400 hover:bg-white/[0.06] hover:text-white'
      : 'text-muted-foreground hover:bg-accent hover:text-foreground'

  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={`Switch to ${next} theme`}
      aria-pressed={theme === 'dark'}
      title={`Switch to ${next} theme`}
      className={`inline-flex items-center gap-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-current ${tone} ${className}`}
    >
      {theme === 'dark' ? (
        <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      {showLabel ? (theme === 'dark' ? 'Light mode' : 'Dark mode') : null}
    </button>
  )
}
