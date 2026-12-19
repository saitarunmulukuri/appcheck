import { describe, expect, it } from 'vitest'

import { diffFindings } from './diff'
import type { Finding } from './api'

function makeFinding(overrides: Partial<Finding>): Finding {
  return {
    id: 1,
    scan_id: 'scan-1',
    title: 'Demo finding',
    description: '',
    severity: 'High',
    confidence: 'High',
    category: 'manifest',
    masvs_category: null,
    evidence: null,
    file_path: 'AndroidManifest.xml',
    recommendation: null,
    verification_status: 'automated',
    source: 'mobsf',
    ...overrides,
  }
}

describe('diffFindings', () => {
  it('returns nothing without a previous scan', () => {
    expect(diffFindings([makeFinding({})], null)).toEqual({})
  })

  it('marks new, changed and unchanged findings', () => {
    const previous = [
      makeFinding({ id: 10, title: 'Same', severity: 'High' }),
      makeFinding({ id: 11, title: 'Worse', severity: 'Low' }),
      makeFinding({ id: 12, title: 'Gone', severity: 'High' }),
    ]
    const current = [
      makeFinding({ id: 1, title: 'Same', severity: 'High' }),
      makeFinding({ id: 2, title: 'Worse', severity: 'High' }),
      makeFinding({ id: 3, title: 'Brand new', severity: 'Medium' }),
    ]

    expect(diffFindings(current, previous)).toEqual({
      1: 'Unchanged',
      2: 'Changed',
      3: 'New',
    })
  })

  it('treats a different file path as a different finding', () => {
    const previous = [makeFinding({ id: 10, title: 'Rule', file_path: 'a.java' })]
    const current = [makeFinding({ id: 1, title: 'Rule', file_path: 'b.java' })]

    expect(diffFindings(current, previous)).toEqual({ 1: 'New' })
  })
})
