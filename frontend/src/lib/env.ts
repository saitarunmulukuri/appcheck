/**
 * Minimal, dependency-free .env parser used by the API-key card.
 *
 * Supports what real .env files contain: a BOM, CRLF or LF line endings,
 * blank lines, `#` comments, `export ` prefixes, single/double/backtick
 * quotes, escaped characters in double quotes, multi-line quoted values and
 * inline comments after unquoted values.
 */

export interface ParsedEnv {
  values: Record<string, string>
  /** Keys that appeared more than once (the last value wins, like dotenv). */
  duplicates: string[]
}

function unescapeDoubleQuoted(value: string): string {
  return value
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\')
}

function stripQuotes(raw: string): string {
  const value = raw.trim()
  if (value.length < 2) {
    return value
  }
  const quote = value[0]
  if (quote !== '"' && quote !== "'" && quote !== '`') {
    return value
  }
  const end = value.lastIndexOf(quote)
  if (end <= 0) {
    return value.slice(1)
  }
  const inner = value.slice(1, end)
  return quote === '"' ? unescapeDoubleQuoted(inner) : inner
}

function cleanValue(raw: string): string {
  const value = raw.trim()
  if (!value) {
    return ''
  }
  if (value.startsWith('"') || value.startsWith("'") || value.startsWith('`')) {
    return stripQuotes(value)
  }
  // Unquoted values: an inline comment starts at whitespace followed by '#'.
  const comment = value.search(/\s#/)
  return (comment === -1 ? value : value.slice(0, comment)).trim()
}

export function parseEnv(text: string): ParsedEnv {
  const values: Record<string, string> = {}
  const duplicates: string[] = []
  const lines = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].replace(/^\s*export\s+/, '')
    if (!line.trim() || line.trimStart().startsWith('#')) {
      continue
    }
    const match = /^\s*([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/.exec(line)
    if (!match) {
      continue
    }
    const [, key, firstPart] = match
    let raw = firstPart
    const quote = raw.trimStart()[0]
    if ((quote === '"' || quote === "'" || quote === '`') && !raw.trimEnd().endsWith(quote)) {
      // A quoted value that continues on the following lines.
      while (index + 1 < lines.length) {
        index += 1
        raw += `\n${lines[index]}`
        if (lines[index].trimEnd().endsWith(quote)) {
          break
        }
      }
    }
    if (key in values) {
      duplicates.push(key)
    }
    values[key] = cleanValue(raw)
  }

  return { values, duplicates }
}

/** Variable names checked, in priority order, when a .env is pasted. */
export const API_KEY_NAMES = [
  'APPCHECK_API_KEY',
  'VITE_APPCHECK_API_KEY',
  'PAYSHIELD_API_KEY',
  'VITE_PAYSHIELD_API_KEY',
  'VITE_API_KEY',
  'API_KEY',
] as const

export interface ExtractedApiKey {
  key: string
  /** Where the key came from, e.g. "PAYSHIELD_API_KEY" or "pasted key". */
  source: string
}

function rawKey(text: string): string {
  const trimmed = text.trim()
  if (
    trimmed.length >= 2 &&
    (trimmed[0] === '"' || trimmed[0] === "'" || trimmed[0] === '`') &&
    trimmed[trimmed.length - 1] === trimmed[0]
  ) {
    return stripQuotes(trimmed)
  }
  return trimmed
}

/**
 * Find the API key in either a bare key or a pasted/uploaded .env file.
 *
 * A single line is always treated as a bare key unless it names a known
 * variable, so opaque keys that contain `=` (base64 padding) are not mangled.
 */
export function extractApiKey(text: string): ExtractedApiKey | null {
  const source = text.replace(/^\uFEFF/, '').trim()
  if (!source) {
    return null
  }

  const multiline = /\r?\n/.test(source)
  const hasKnownName = API_KEY_NAMES.some((name) =>
    new RegExp(`(^|[^A-Za-z0-9_])${name}\\s*=`).test(source),
  )
  const { values } = parseEnv(source)
  const hasAssignment = Object.keys(values).length > 0

  if (hasKnownName || (multiline && hasAssignment)) {
    for (const name of API_KEY_NAMES) {
      const value = values[name]?.trim()
      if (value) {
        return { key: value, source: name }
      }
    }
  }

  // Fall back to a bare key: exactly one non-empty line without whitespace.
  const lines = source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length === 1 && !/\s/.test(lines[0])) {
    const key = rawKey(lines[0])
    if (key) {
      return { key, source: 'pasted key' }
    }
  }
  return null
}
