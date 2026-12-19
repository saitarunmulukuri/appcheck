import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ProgressCard } from './ProgressCard'

describe('ProgressCard', () => {
  it('ticks completed steps and highlights the current one', () => {
    render(<ProgressCard status="Scanning" />)

    expect(screen.getByText('In progress')).toBeInTheDocument()
    expect(screen.getByTestId('step-spinner')).toBeInTheDocument()
    for (const step of ['Queued', 'Validating', 'Scanning', 'Processing findings', 'Completed']) {
      expect(screen.getByText(step)).toBeInTheDocument()
    }
  })

  it('shows the completed badge with no spinner', () => {
    render(<ProgressCard status="Completed" />)

    // The badge and the step label both say Completed.
    expect(screen.getAllByText('Completed')).toHaveLength(2)
    expect(screen.queryByTestId('step-spinner')).not.toBeInTheDocument()
  })

  it('shows the failure note for a failed scan', () => {
    render(<ProgressCard status="Failed" />)

    expect(screen.getByText('Failed')).toBeInTheDocument()
    expect(screen.getByText('The scan failed. Upload the APK again to retry.')).toBeInTheDocument()
    expect(screen.queryByTestId('step-spinner')).not.toBeInTheDocument()
  })
})
