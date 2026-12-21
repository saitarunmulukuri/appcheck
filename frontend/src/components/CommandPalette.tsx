import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import {
  FileSearch2,
  History,
  LayoutDashboard,
  ReceiptText,
  Settings,
  SlidersHorizontal,
  Smartphone,
  UploadCloud,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { type Evidence, type Scan, getOverview, listEvidence } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { navigate } from '@/lib/router'

const NAV_ENTRIES: { label: string; hint: string; icon: LucideIcon; to: string }[] = [
  { label: 'Overview', hint: 'Dashboard totals', icon: LayoutDashboard, to: '/' },
  { label: 'Upload APK', hint: 'Analyse an APK', icon: UploadCloud, to: '/upload' },
  { label: 'Scan history', hint: 'Every uploaded APK', icon: History, to: '/scans' },
  { label: 'Apps', hint: 'Grouped applications', icon: Smartphone, to: '/apps' },
  {
    label: 'Transaction evidence',
    hint: 'Imports and indicators',
    icon: ReceiptText,
    to: '/evidence',
  },
  { label: 'Fraud rules', hint: 'Indicator settings', icon: SlidersHorizontal, to: '/rules' },
  { label: 'Settings', hint: 'API key and status', icon: Settings, to: '/settings' },
]

interface PaletteItem {
  id: string
  group: string
  label: string
  hint?: string
  icon: LucideIcon
  to: string
}

interface CommandPaletteProps {
  open: boolean
  onClose: () => void
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [scans, setScans] = useState<Scan[]>([])
  const [evidence, setEvidence] = useState<Evidence[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const restoreFocusRef = useRef<HTMLElement | null>(null)
  const selectedRef = useRef(false)

  useEffect(() => {
    if (!open) {
      return
    }
    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    selectedRef.current = false
    setQuery('')
    setActive(0)
    inputRef.current?.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
      if (!selectedRef.current) {
        restoreFocusRef.current?.focus()
      }
    }
  }, [open])

  useEffect(() => {
    if (!open) {
      return
    }
    let cancelled = false
    Promise.allSettled([getOverview(), listEvidence({ page: 1, pageSize: 25 })]).then(
      ([overviewResult, evidenceResult]) => {
        if (cancelled) {
          return
        }
        if (overviewResult.status === 'fulfilled') {
          setScans(overviewResult.value.recent_scans)
        }
        if (evidenceResult.status === 'fulfilled') {
          setEvidence(evidenceResult.value.items)
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [open])

  const items = useMemo<PaletteItem[]>(() => {
    const all: PaletteItem[] = [
      ...NAV_ENTRIES.map((entry) => ({
        id: `page-${entry.to}`,
        group: 'Pages',
        label: entry.label,
        hint: entry.hint,
        icon: entry.icon,
        to: entry.to,
      })),
      ...scans.map((scan) => ({
        id: `scan-${scan.scan_id}`,
        group: 'Recent scans',
        label: scan.application_name ?? scan.filename,
        hint: `${scan.filename} · ${scan.status}`,
        icon: FileSearch2,
        to: `/scans/${scan.scan_id}`,
      })),
      ...evidence.map((item) => ({
        id: `evidence-${item.id}`,
        group: 'Statement imports',
        label: item.original_filename,
        hint: `${item.row_count ?? 0} rows · ${formatDateTime(item.created_at)}`,
        icon: ReceiptText,
        to: `/evidence/${item.id}`,
      })),
    ]
    const needle = query.trim().toLowerCase()
    if (!needle) {
      return all
    }
    const words = needle.split(/\s+/)
    const score = (item: PaletteItem): number => {
      const label = item.label.toLowerCase()
      const hint = (item.hint ?? '').toLowerCase()
      if (label === needle) return 0
      if (label.startsWith(needle)) return 1
      if (label.includes(needle)) return 2
      if (hint.includes(needle)) return 3
      return 4
    }
    // Keep group order but rank the best match inside each group first.
    const groups = new Map<string, { item: PaletteItem; score: number; order: number }[]>()
    all.forEach((item, order) => {
      const haystack = `${item.label} ${item.hint ?? ''} ${item.group}`.toLowerCase()
      if (!words.every((word) => haystack.includes(word))) {
        return
      }
      const entries = groups.get(item.group) ?? []
      entries.push({ item, score: score(item), order })
      groups.set(item.group, entries)
    })
    return [...groups.values()].flatMap((entries) =>
      entries.sort((a, b) => a.score - b.score || a.order - b.order).map((entry) => entry.item),
    )
  }, [query, scans, evidence])

  const activeIndex = Math.min(active, Math.max(0, items.length - 1))

  const select = (item: PaletteItem) => {
    selectedRef.current = true
    onClose()
    navigate(item.to)
  }

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((current) => Math.min(items.length - 1, current + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((current) => Math.max(0, current - 1))
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActive(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActive(Math.max(0, items.length - 1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const item = items[activeIndex]
      if (item) {
        select(item)
      }
    } else if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    } else if (event.key === 'Tab') {
      event.preventDefault()
    }
  }

  if (!open) {
    return null
  }

  let lastGroup = ''
  return (
    <div className="fixed inset-0 z-50 print:hidden">
      <div
        className="absolute inset-0 animate-fade-in bg-slate-950/40"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="relative mx-auto mt-[8vh] w-[min(92vw,36rem)] animate-modal-in overflow-hidden rounded-lg border border-border bg-card shadow-2xl sm:mt-[12vh]"
      >
        <div className="flex items-center gap-2.5 border-b border-border px-4">
          <span className="font-mono text-sm text-muted-foreground" aria-hidden="true">
            &gt;
          </span>
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActive(0)
            }}
            onKeyDown={onInputKeyDown}
            placeholder="Jump to a page, scan or statement..."
            aria-label="Search pages, scans and statements"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-list"
            aria-autocomplete="list"
            aria-activedescendant={
              items.length > 0 ? `command-palette-item-${activeIndex}` : undefined
            }
            className="h-12 w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <span className="hidden font-mono text-[11px] text-muted-foreground sm:inline">Esc</span>
        </div>

        <ul
          role="listbox"
          id="command-palette-list"
          aria-label="Command results"
          className="max-h-[52vh] overflow-y-auto py-2"
        >
          {items.length === 0 ? (
            <li className="px-4 py-6 text-center text-sm text-muted-foreground">
              No matches for “{query.trim()}”.
            </li>
          ) : (
            items.map((item, index) => {
              const Icon = item.icon
              const showGroup = item.group !== lastGroup
              lastGroup = item.group
              return (
                <li key={item.id}>
                  {showGroup ? (
                    <p className="section-label px-4 pb-1 pt-2.5">{item.group}</p>
                  ) : null}
                  <div
                    role="option"
                    id={`command-palette-item-${index}`}
                    aria-selected={index === activeIndex}
                    onClick={() => select(item)}
                    onMouseMove={() => setActive(index)}
                    className={`mx-2 flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 transition-colors ${
                      index === activeIndex ? 'bg-accent text-foreground' : 'text-muted-foreground'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {item.label}
                      </span>
                      {item.hint ? (
                        <span className="block truncate text-xs text-muted-foreground">
                          {item.hint}
                        </span>
                      ) : null}
                    </span>
                  </div>
                </li>
              )
            })
          )}
        </ul>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border bg-secondary/40 px-4 py-2 font-mono text-[11px] text-muted-foreground">
          <span>↑↓ navigate</span>
          <span>↵ open</span>
          <span>esc close</span>
        </div>
      </div>
    </div>
  )
}
