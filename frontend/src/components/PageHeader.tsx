import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'

interface PageHeaderProps {
  title: string
  description?: string
  back?: { href: string; label: string }
  actions?: ReactNode
  children?: ReactNode
}

export function PageHeader({ title, description, back, actions, children }: PageHeaderProps) {
  return (
    <header className="mb-6 animate-page-in">
      {back ? (
        <a
          href={`#${back.href}`}
          className="mb-3 inline-flex min-h-9 items-center gap-1.5 rounded-sm text-[13px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {back.label}
        </a>
      ) : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="page-title break-words">
            {title}
            <span className="terminal-cursor" aria-hidden="true" />
          </h1>
          {description ? <p className="page-description">{description}</p> : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 print:hidden">{actions}</div>
        ) : null}
      </div>
      {children}
    </header>
  )
}
