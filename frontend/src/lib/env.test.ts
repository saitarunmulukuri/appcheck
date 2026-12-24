import { describe, expect, it } from 'vitest'

import { extractApiKey, parseEnv } from './env'

describe('parseEnv', () => {
  it('parses plain assignments, comments and blank lines', () => {
    const { values } = parseEnv(
      ['# comment', '', 'FOO=bar', 'BAZ = qux', 'EMPTY=', 'URL=http://x:1/a=b'].join('\n'),
    )
    expect(values).toEqual({ FOO: 'bar', BAZ: 'qux', EMPTY: '', URL: 'http://x:1/a=b' })
  })

  it('handles export prefixes, CRLF, a BOM and inline comments', () => {
    const { values } = parseEnv('\uFEFFexport API_KEY="abc"\r\nOTHER=value # trailing\r\n')
    expect(values.API_KEY).toBe('abc')
    expect(values.OTHER).toBe('value')
  })

  it('handles quoting styles and escapes', () => {
    const { values } = parseEnv(
      ["SINGLE='keep $HOME literal'", 'DOUBLE="line1\\nline2\\t\\"quoted\\""', 'TICK=`tick`'].join(
        '\n',
      ),
    )
    expect(values.SINGLE).toBe('keep $HOME literal')
    expect(values.DOUBLE).toBe('line1\nline2\t"quoted"')
    expect(values.TICK).toBe('tick')
  })

  it('joins multi-line quoted values', () => {
    const { values } = parseEnv('PRIVATE_KEY="-----BEGIN-----\nabc\ndef\n-----END-----"\nNEXT=1')
    expect(values.PRIVATE_KEY).toBe('-----BEGIN-----\nabc\ndef\n-----END-----')
    expect(values.NEXT).toBe('1')
  })

  it('reports duplicate keys and keeps the last value', () => {
    const { values, duplicates } = parseEnv('A=1\nA=2')
    expect(values.A).toBe('2')
    expect(duplicates).toEqual(['A'])
  })
})

describe('extractApiKey', () => {
  it('accepts a bare key, with or without quotes and a trailing newline', () => {
    expect(extractApiKey('demo-local-key')).toEqual({ key: 'demo-local-key', source: 'pasted key' })
    expect(extractApiKey('"demo-local-key"')).toEqual({
      key: 'demo-local-key',
      source: 'pasted key',
    })
    expect(extractApiKey('  demo-local-key\n')?.key).toBe('demo-local-key')
  })

  it('does not mangle an opaque key containing equals signs', () => {
    expect(extractApiKey('AbC+/def==')?.key).toBe('AbC+/def==')
  })

  it('reads APPCHECK_API_KEY from .env text regardless of order or quoting', () => {
    const text = [
      '# backend configuration',
      'DATABASE_URL=postgresql://user:pass@db:5432/appcheck',
      'export APPCHECK_API_KEY = "  s3cret-key  "',
      'MOBSF_API_KEY=other',
    ].join('\r\n')
    expect(extractApiKey(text)).toEqual({ key: 's3cret-key', source: 'APPCHECK_API_KEY' })
  })

  it('prefers APPCHECK_API_KEY and falls back to PAYSHIELD_API_KEY or VITE_API_KEY', () => {
    expect(extractApiKey('PAYSHIELD_API_KEY=legacy-key\nAPPCHECK_API_KEY=shared-key')?.source).toBe(
      'APPCHECK_API_KEY',
    )
    expect(extractApiKey('PAYSHIELD_API_KEY=legacy-key')?.key).toBe('legacy-key')
    expect(extractApiKey('VITE_API_KEY=vite-key')?.key).toBe('vite-key')
  })

  it('returns null when a .env has no recognisable key', () => {
    expect(extractApiKey('FOO=1\nBAR=2')).toBeNull()
    expect(extractApiKey('APPCHECK_API_KEY=\nFOO=1')).toBeNull()
    expect(extractApiKey('   ')).toBeNull()
  })
})
