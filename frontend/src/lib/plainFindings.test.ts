import { describe, expect, it } from 'vitest'
import type { Finding } from './api'
import { describeFinding, summarizeEvidence } from './plainFindings'

function baseFinding(overrides: Partial<Finding>): Finding {
  return {
    id: 1,
    scan_id: 'scan-1',
    title: 'android logging',
    description: 'CWE-532: Insertion of Sensitive Information into Log File',
    severity: 'High',
    confidence: 'High',
    category: 'code',
    masvs_category: 'MASVS-STORAGE-2',
    evidence: null,
    file_path: 'defpackage/aab.java',
    recommendation:
      'Review the flagged source code and apply secure coding practices for this rule.',
    verification_status: 'automated',
    source: 'mobsf',
    ...overrides,
  }
}

describe('describeFinding', () => {
  it('translates raw android logging finding and summarizes JSON file map', () => {
    const info = describeFinding(
      baseFinding({
        evidence: JSON.stringify({
          'defpackage/aab.java': '27,81',
          'defpackage/aae.java': '20,26,23',
          'defpackage/aal.java': '59,83',
          'defpackage/aba.java': '39',
        }),
      }),
    )
    expect(info.title).toBe('App writes internal activity logs')
    expect(info.meaning).toMatch(/diagnostic messages/i)
    expect(info.action).toMatch(/sensitive user data/i)
    expect(info.evidenceSummary).toBe(
      'Spotted in 4 code files (aab.java, aae.java, aal.java +1 more)',
    )
    expect(info.originalTitle).toBe('android logging')
    expect(info.technicalNote).toContain('CWE-532')
  })

  it('translates minSdk vulnerable version warning cleanly', () => {
    const info = describeFinding(
      baseFinding({
        title: 'App can be installed on a vulnerable unpatched Android version 6.0-6.0.1, [minSdk=23]',
        category: 'manifest',
        description: '',
        recommendation: '',
      }),
    )
    expect(info.title).toBe('Supports very old Android (6.0+)')
    expect(info.meaning).toMatch(/no longer receive security updates/i)
    expect(info.action).toMatch(/newer Android version/i)
  })

  it('falls back cleanly on unknown snake_case code rules', () => {
    const info = describeFinding(
      baseFinding({
        title: 'custom_unknown_check',
        description: 'CWE-200: Exposure of Sensitive Information',
      }),
    )
    expect(info.title).toBe('Custom unknown check')
    expect(info.meaning).toMatch(/automated code scanner/i)
    expect(info.technicalNote).toContain('CWE-200')
  })

  it('handles non-JSON and malformed evidence safely', () => {
    expect(summarizeEvidence('{bad json')).toBe(
      'Detailed code references are available in Technical details below.',
    )
    expect(summarizeEvidence('usesCleartextTraffic="true"')).toBe('usesCleartextTraffic="true"')
    expect(summarizeEvidence(null)).toBeNull()
  })
})
