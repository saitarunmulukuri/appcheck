import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SplashScreen } from './SplashScreen'

afterEach(() => {
  vi.useRealTimers()
})

it('shows splash screen for 3 seconds then calls onDone', () => {
  vi.useFakeTimers()
  const onDone = vi.fn()
  render(<SplashScreen onDone={onDone} durationMs={3000} />)

  expect(screen.getByRole('status', { name: 'Loading AppCheck' })).toBeInTheDocument()
  expect(screen.getByText('AppCheck')).toBeInTheDocument()

  act(() => {
    vi.advanceTimersByTime(2999)
  })
  expect(onDone).not.toHaveBeenCalled()

  act(() => {
    vi.advanceTimersByTime(1)
  })
  expect(onDone).toHaveBeenCalledTimes(1)
})
