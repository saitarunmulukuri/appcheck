import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Download,
  History,
  Info,
  LayoutDashboard,
  Menu,
  Package,
  ReceiptText,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  UploadCloud,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { CommandPalette } from '@/components/CommandPalette'
import { ThemeToggle } from '@/components/ThemeToggle'
import { isInstalledApp } from '@/lib/platform'

export interface ShellNotice {
  kind: 'error' | 'info' | 'success'
  message: string
}

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  active: (path: string, first: string) => boolean
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, active: (path) => path === '/' },
  {
    to: '/upload',
    label: 'Upload APK',
    icon: UploadCloud,
    active: (_, first) => first === 'upload',
  },
  {
    to: '/scans',
    label: 'Scan history',
    icon: History,
    active: (_, first) => first === 'scans',
  },
  { to: '/apps', label: 'Apps', icon: Smartphone, active: (_, first) => first === 'apps' },
  {
    to: '/installed-apps',
    label: 'Installed apps',
    icon: Package,
    active: (_, first) => first === 'installed-apps',
  },
  {
    to: '/evidence',
    label: 'Transaction evidence',
    icon: ReceiptText,
    active: (_, first) => first === 'evidence' || first === 'transactions',
  },
  {
    to: '/rules',
    label: 'Fraud rules',
    icon: SlidersHorizontal,
    active: (_, first) => first === 'rules',
  },
  {
    to: '/settings',
    label: 'Settings',
    icon: Settings,
    active: (_, first) => first === 'settings',
  },
]

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={`flex shrink-0 items-center justify-center border border-white/20 bg-transparent text-white ${
          compact ? 'h-8 w-8' : 'h-9 w-9'
        }`}
      >
        <ShieldCheck className={compact ? 'h-4 w-4' : 'h-5 w-5'} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p
          className={`font-semibold leading-tight text-white ${compact ? 'text-[15px]' : 'text-base'}`}
        >
          PayShield
        </p>
        <p className="text-[11px] leading-4 text-slate-400">Android APK Security Analyser</p>
      </div>
    </div>
  )
}

function SidebarNav({
  path,
  onNavigate,
  idPrefix,
}: {
  path: string
  onNavigate?: () => void
  idPrefix: string
}) {
  const first = path.split('/').filter(Boolean)[0] ?? ''
  return (
    <nav
      aria-label={idPrefix === 'mobile' ? 'Mobile navigation' : 'Main navigation'}
      className="space-y-0.5"
    >
      {NAV_ITEMS.map((item) => {
        const isActive = item.active(path, first)
        const Icon = item.icon
        return (
          <a
            key={item.to}
            href={`#${item.to}`}
            onClick={onNavigate}
            aria-current={isActive ? 'page' : undefined}
            className={`flex min-h-11 items-center gap-3 rounded-md px-3 font-mono text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/50 ${
              isActive
                ? 'bg-white/[0.09] text-white'
                : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            <Icon
              className={`h-[18px] w-[18px] shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`}
              aria-hidden="true"
            />
            {item.label}
          </a>
        )
      })}
    </nav>
  )
}

function NoticeIcon({ kind }: { kind: ShellNotice['kind'] }) {
  if (kind === 'error') {
    return <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
  }
  if (kind === 'success') {
    return <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
  }
  return <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
}

const noticeStyles: Record<ShellNotice['kind'], string> = {
  error: 'border-foreground bg-secondary text-foreground',
  info: 'border-border bg-secondary text-foreground',
  success: 'border-foreground/40 bg-secondary text-foreground',
}

interface AppShellProps {
  path: string
  notice?: ShellNotice | null
  onDismissNotice?: () => void
  children: ReactNode
}

export function AppShell({ path, notice, onDismissNotice, children }: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const installed = isInstalledApp()
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const drawerRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const initialRender = useRef(true)

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false)
    menuButtonRef.current?.focus()
  }, [])

  useEffect(() => {
    setDrawerOpen(false)
  }, [path])

  // Ctrl/Cmd+K opens the command palette from anywhere.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setDrawerOpen(false)
        setPaletteOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // Move focus to the page content after client-side navigation.
  useEffect(() => {
    if (initialRender.current) {
      initialRender.current = false
      return
    }
    mainRef.current?.focus()
  }, [path])

  useEffect(() => {
    if (!drawerOpen) {
      return
    }
    const drawer = drawerRef.current
    if (drawer) {
      const focusable = drawer.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      focusable[0]?.focus()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeDrawer()
        return
      }
      if (event.key !== 'Tab' || !drawer) {
        return
      }
      const focusable = drawer.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      if (focusable.length === 0) {
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [drawerOpen, closeDrawer])

  return (
    <div className="min-h-screen bg-background">
      <a
        href="#main-content"
        onClick={(event) => {
          event.preventDefault()
          mainRef.current?.focus()
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[60] focus:inline-flex focus:min-h-10 focus:items-center focus:rounded-md focus:border focus:border-border focus:bg-card focus:px-4 focus:text-sm focus:font-medium focus:text-foreground focus:shadow-md focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-white/10 bg-sidebar text-sidebar-foreground lg:flex print:hidden">
        <div className="border-b border-white/10 px-5 py-5">
          <Brand />
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Open command palette"
            className="mb-4 flex min-h-10 w-full items-center gap-2 rounded-md border border-white/15 bg-transparent px-3 font-mono text-[12px] text-slate-400 transition-colors hover:border-white/30 hover:text-slate-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/50"
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="flex-1 text-left">Jump to...</span>
            <kbd className="font-mono text-[10px] leading-none text-slate-500">Ctrl K</kbd>
          </button>
          <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
            Workspace
          </p>
          <SidebarNav path={path} idPrefix="desktop" />
        </div>
        <div className="space-y-3 border-t border-white/10 px-5 py-4">
          <ThemeToggle variant="sidebar" showLabel className="min-h-9 w-full px-2" />
          {installed ? null : (
            <a
              href="/PayShield-debug.apk"
              download
              className="inline-flex min-h-9 items-center gap-2 text-[13px] font-medium text-slate-300 hover:text-white"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Download Android APK
            </a>
          )}
          <p className="text-[11px] leading-4 text-slate-500">
            Indicative results. Static analysis only.
          </p>
        </div>
      </aside>

      {drawerOpen ? (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
        >
          <div
            className="absolute inset-0 animate-fade-in bg-slate-950/50"
            onClick={closeDrawer}
            aria-hidden="true"
          />
          <div
            ref={drawerRef}
            className="absolute inset-y-0 left-0 flex w-72 max-w-[86vw] animate-drawer-in flex-col bg-sidebar text-sidebar-foreground shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
              <Brand compact />
              <button
                type="button"
                onClick={closeDrawer}
                aria-label="Close navigation"
                className="flex h-10 w-10 items-center justify-center rounded-md text-slate-300 hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/50"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-4">
              <SidebarNav path={path} onNavigate={() => setDrawerOpen(false)} idPrefix="mobile" />
            </div>
            <div className="space-y-2 border-t border-white/10 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
              {installed ? null : (
                <a
                  href="/PayShield-debug.apk"
                  download
                  className="inline-flex min-h-10 items-center gap-2 text-[13px] font-medium text-slate-300 hover:text-white"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Download Android APK
                </a>
              )}
              <p className="text-[11px] leading-4 text-slate-500">
                Indicative results. Static analysis only.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <div className="flex min-h-screen flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex min-h-14 items-center justify-between border-b border-border bg-card pb-0 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] sm:pl-4 sm:pr-4 lg:hidden print:hidden">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation"
            aria-expanded={drawerOpen}
            className="flex h-11 w-11 items-center justify-center rounded-md text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center bg-foreground text-background">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-[15px] font-semibold text-foreground">PayShield</span>
          </div>
          <div className="flex items-center gap-1">
            <ThemeToggle className="h-11 w-11 justify-center" />
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open command palette"
              className="flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>
            {installed ? null : (
              <a
                href="/PayShield-debug.apk"
                download
                aria-label="Download Android APK"
                className="flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
              </a>
            )}
          </div>
        </header>

        <main
          ref={mainRef}
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 focus:outline-none sm:px-6 lg:px-8 lg:py-8 print:max-w-none print:p-0"
        >
          {notice ? (
            <div
              role={notice.kind === 'error' ? 'alert' : 'status'}
              className={`mb-5 flex animate-fade-in items-start gap-3 rounded-md border px-4 py-3 text-sm print:hidden ${
                noticeStyles[notice.kind]
              }`}
            >
              <NoticeIcon kind={notice.kind} />
              <span className="min-w-0 flex-1 break-words leading-relaxed">{notice.message}</span>
              {onDismissNotice ? (
                <button
                  type="button"
                  onClick={onDismissNotice}
                  aria-label="Dismiss message"
                  className="-m-2 ml-0 flex h-9 w-9 shrink-0 items-center justify-center rounded-md hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-current"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : null}
          {children}
        </main>

        <footer className="border-t border-border px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 text-xs text-muted-foreground sm:px-6 lg:px-8 print:hidden">
          <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-1 sm:flex-row">
            <span>Indicative results. Static analysis only.</span>
            <span>PayShield · Authorised test builds only</span>
          </div>
        </footer>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  )
}
