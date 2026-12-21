import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AppShell } from './AppShell'

function mockFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/api/v1/overview')) {
        return new Response(
          JSON.stringify({
            scans_total: 0,
            scans_completed: 0,
            scans_active: 0,
            scans_failed: 0,
            apps_total: 0,
            severity_counts: {},
            recent_scans: [],
            apps: [],
            evidence: { imports: 0, transactions: 0, indicators: 0 },
          }),
          { status: 200 },
        )
      }
      if (url.includes('/api/v1/evidence')) {
        return new Response(JSON.stringify({ items: [], total: 0, page: 1, page_size: 25 }), {
          status: 200,
        })
      }
      return new Response('{}', { status: 200 })
    }),
  )
}

function renderShell() {
  return render(
    <AppShell path="/">
      <h1>Overview</h1>
    </AppShell>,
  )
}

describe('AppShell command palette', () => {
  beforeEach(() => {
    window.location.hash = '#/'
    mockFetch()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    window.location.hash = '#/'
  })

  it('exposes a skip link and the main landmark', () => {
    renderShell()
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute(
      'href',
      '#main-content',
    )
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content')
  })

  it('opens with Ctrl+K, filters and navigates with Enter', async () => {
    renderShell()

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const dialog = await screen.findByRole('dialog', { name: 'Command palette' })
    expect(dialog).toBeInTheDocument()
    const input = screen.getByRole('combobox', { name: 'Search pages, scans and statements' })
    expect(input).toHaveFocus()

    await userEvent.type(input, 'settings')
    expect(within(dialog).getByText('Settings')).toBeInTheDocument()
    expect(within(dialog).queryByText('Upload APK')).not.toBeInTheDocument()

    await userEvent.keyboard('{Enter}')
    expect(window.location.hash).toBe('#/settings')
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument()
  })

  it('closes with Escape and with Ctrl+K again', async () => {
    renderShell()

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    await screen.findByRole('dialog', { name: 'Command palette' })
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    await screen.findByRole('dialog', { name: 'Command palette' })
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument()
  })
})
