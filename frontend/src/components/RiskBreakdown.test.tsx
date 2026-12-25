import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Finding } from '@/lib/api'
import { computeRiskBuckets, RiskBreakdown } from './RiskBreakdown'
import { PrivacyCockpit } from './ShareCardModal'

function mkFinding(id: number, title: string, category: string, severity: string): Finding {
  return {
    id,
    scan_id: 's1',
    title,
    description: '',
    severity,
    confidence: 'High',
    category,
    masvs_category: null,
    evidence: null,
    file_path: null,
    recommendation: null,
    verification_status: 'automated',
    source: 'mobsf',
  }
}

describe('RiskBreakdown', () => {
  it('groups findings into category meters and scores exposure', () => {
    const findings = [
      mkFinding(1, 'Cleartext HTTP allowed', 'network', 'High'),
      mkFinding(2, 'Weak AES/ECB cipher', 'crypto', 'Medium'),
      mkFinding(3, 'android logging', 'code', 'Low'),
    ]
    const buckets = computeRiskBuckets(findings)
    expect(buckets.find((b) => b.key === 'network')?.count).toBe(1)
    expect(buckets.find((b) => b.key === 'crypto')?.count).toBe(1)
    expect(buckets.find((b) => b.key === 'storage')?.count).toBe(1)

    render(<RiskBreakdown findings={findings} />)
    expect(screen.getByText('Risk by category')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Network exposure' })).toBeInTheDocument()
  })
})

describe('PrivacyCockpit', () => {
  it('deduplicates packages, averages scores, and counts sensitive grants', () => {
    const onOpen = vi.fn()
    render(
      <PrivacyCockpit
        onOpenReport={onOpen}
        items={[
          {
            time: 1,
            pkg: 'com.alpha',
            name: 'Alpha',
            mode: 'installed',
            permissions: ['CAMERA'],
            access: { CAMERA: true },
            lastScore: 20,
            lastGrade: 'B',
          },
          {
            time: 2,
            pkg: 'com.alpha',
            name: 'Alpha',
            mode: 'installed',
            permissions: ['CAMERA', 'RECORD_AUDIO'],
            access: { CAMERA: true, RECORD_AUDIO: true },
            lastScore: 40,
            lastGrade: 'C',
          },
          {
            time: 3,
            pkg: 'com.beta',
            name: 'Beta',
            mode: 'installed',
            permissions: ['ACCESS_FINE_LOCATION'],
            access: { ACCESS_FINE_LOCATION: true },
            lastScore: 60,
            lastGrade: 'D',
          },
        ]}
      />,
    )
    expect(screen.getByText('2 unique apps audited')).toBeInTheDocument()
    expect(screen.getByText('50')).toBeInTheDocument()
    expect(screen.getByText(/Beta · 60\/100 \(D\)/)).toBeInTheDocument()
  })
})
