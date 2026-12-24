import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import type { Finding } from '@/lib/api'
import { Plan } from './Plan'

const row: Finding = {
  id: 1,
  scan_id: 'one',
  title: 'Example',
  category: 'certificate',
  confidence: 'High',
  severity: 'High',
  evidence: 'fixture certificate',
  source: 'fixture',
  file_path: 'AndroidManifest.xml',
  description: '',
  verification_status: 'automated',
  recommendation: null,
  masvs_category: null,
}

it('counts repeats once and retains both references', () => {
  render(<Plan findings={[row, { ...row, id: 2 }]} print />)
  expect(screen.getByText('Grade B · 85/100')).toBeInTheDocument()
  expect(screen.getByText('fixture #1, fixture #2')).toBeInTheDocument()
})

it('keeps uncertainty visible and links related findings', () => {
  render(<Plan findings={[row, { ...row, id: 3, evidence: null }]} print />)
  expect(screen.getByText('Grade C · 77/100')).toBeInTheDocument()
  expect(screen.getByText(/Manual review/)).toBeInTheDocument()
  expect(screen.getByText(/2 shared links/)).toBeInTheDocument()
})

it('withholds grades on empty results', () => {
  render(<Plan findings={[]} />)
  expect(screen.getByText(/No findings to grade/)).toBeInTheDocument()
})

it('excludes permissions from the grade', () => {
  render(<Plan findings={[{ ...row, category: 'permission' }]} />)
  expect(screen.getByText(/No findings to grade/)).toBeInTheDocument()
})
