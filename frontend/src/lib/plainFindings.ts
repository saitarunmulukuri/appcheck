import type { Finding } from './api'

export interface PlainFinding {
  title: string
  preview: string
  meaning: string
  action: string
  evidenceSummary: string | null
  rawEvidence: string | null
  originalTitle: string | null
  technicalNote: string | null
}

interface RuleCopy {
  test: RegExp
  title: (match: RegExpMatchArray, f: Finding) => string
  preview: string
  meaning: string
  action: string
}

const RULES: RuleCopy[] = [
  {
    test: /vulnerable unpatched android version\s*([\d.-]+)?(?:.*minsdk\s*=\s*(\d+))?/i,
    title: (_m, f) => {
      const sdkMatch = f.title.match(/minsdk\s*=\s*(\d+)/i)
      const verMatch = f.title.match(/android version\s*([\d.]+)/i)
      if (verMatch) return `Supports very old Android (${verMatch[1]}+)`
      if (sdkMatch) return `Supports older Android (API ${sdkMatch[1]}+)`
      return 'Supports older Android versions'
    },
    preview: 'Older Android phones no longer get security fixes',
    meaning:
      'This app allows itself to be installed on very old versions of Android that no longer receive security updates from Google.',
    action:
      'If your phone runs a newer Android version, this does not put your device at immediate risk. It mainly matters if the app is used on older, unpatched phones.',
  },
  {
    test: /\bandroid logging\b|\blog\.(?:d|i|v|w|e)\b/i,
    title: () => 'App writes internal activity logs',
    preview: 'Normal for debugging, risky only if secrets are logged',
    meaning:
      'The app includes code that writes diagnostic messages (logs) while running. Most apps use logs for troubleshooting, but private data like tokens or passwords should never be written to them.',
    action:
      'For everyday users this is usually normal in large apps. Developers should make sure no sensitive user data is printed in release logs.',
  },
  {
    test: /\bread[\s_]*write[\s_]*external\b|\bexternal[\s_]*storage\b/i,
    title: () => 'Reads or saves files in shared storage',
    preview: 'Files stored outside private space may be visible',
    meaning:
      'The app uses shared phone storage where other apps with storage access might be able to read or modify those files.',
    action:
      'Check what storage access you granted in Android Settings. Developers should keep sensitive files inside the app’s private folder.',
  },
  {
    test: /\bdebuggable\b|android:debuggable/i,
    title: () => 'App is in developer test mode',
    preview: 'Makes it much easier to inspect or tamper with app data',
    meaning:
      'A developer testing switch is still turned on inside this app. This lets someone connected to the phone inspect app memory, files, and behaviour.',
    action:
      'Avoid entering sensitive information in test builds unless you built it yourself. Developers should turn off debug mode before releasing.',
  },
  {
    test: /\ballowbackup\b|backup enabled/i,
    title: () => 'App data can be backed up',
    preview: 'Stored data may be copied off the phone in backups',
    meaning:
      'Android backup is enabled for this app, so its saved settings or files can be included when backing up the device or transferring data.',
    action:
      'For regular apps this is often convenient. For banking or private apps, developers usually disable backups for sensitive records.',
  },
  {
    test: /\bcleartext\b|\busescleartexttraffic\b|insecure http|\bhttp url\b/i,
    title: () => 'Allows unencrypted internet connections',
    preview: 'Data sent over plain HTTP can be seen on open Wi-Fi',
    meaning:
      'The app allows or references regular unencrypted web connections (HTTP) instead of always requiring locked HTTPS connections.',
    action:
      'Avoid using sensitive features on public Wi-Fi without HTTPS. Developers should enforce HTTPS for all network traffic.',
  },
  {
    test: /sslerrorhandler\.proceed|bypasses tls|trust(?:s)? all|hostname.*verif|user-installed certificates|insecure ssl/i,
    title: () => 'Weak secure-connection (HTTPS) checks',
    preview: 'Could allow someone on the same network to intercept data',
    meaning:
      'Code or settings inside the app may accept untrusted or modified security certificates instead of rejecting unsafe HTTPS connections.',
    action:
      'Be cautious on untrusted Wi-Fi networks. Developers should always enforce strict certificate validation and reject invalid certificates.',
  },
  {
    test: /unprotected exported\s+(activity|service|receiver|provider)/i,
    title: (m) => {
      const kind = m[1].toLowerCase()
      const label =
        kind === 'activity'
          ? 'screen'
          : kind === 'service'
            ? 'background task'
            : kind === 'receiver'
              ? 'event handler'
              : 'data store'
      return `App ${label} can be opened by other apps`
    },
    preview: 'Exposed component without an explicit permission check',
    meaning:
      'A part of this app is marked open so other apps on the phone can trigger or talk to it directly without asking for a special permission.',
    action:
      'Some apps need this (for example, opening links or sharing files). Developers should close any internal component that does not need to be shared.',
  },
  {
    test: /\baes.*ecb\b|\bweak cipher\b|\bcipher\b|\bdes\b|\brc4\b/i,
    title: () => 'Uses an older encryption method',
    preview: 'Modern encryption standards are stronger',
    meaning:
      'The app references an older way of scrambling data that security experts consider weaker than modern standards like AES-GCM.',
    action:
      'This is a code-quality finding for the app’s developer. It does not prove data is exposed, but developers should upgrade to modern encryption.',
  },
  {
    test: /\bsha[\s_-]*1\b|\bmd5\b|legacy digest|weak hash/i,
    title: () => 'Uses an older data fingerprint method',
    preview: 'MD5 and SHA-1 are weaker than SHA-256',
    meaning:
      'The app uses an older hashing method (like MD5 or SHA-1). These are fine for simple file checks, but weak for passwords or security signatures.',
    action:
      'No immediate action is needed for users. Developers should switch to SHA-256 or stronger password hashing where security matters.',
  },
  {
    test: /\brandom\b|insecure random/i,
    title: () => 'Uses predictable random numbers',
    preview: 'Okay for games or UI, weak for security codes',
    meaning:
      'The app uses a basic random-number generator that is not meant for passwords, keys, or security tokens.',
    action:
      'Often harmless if used for layout or everyday features. Developers should use SecureRandom for anything security-related.',
  },
  {
    test: /webview|addjavascriptinterface|javascript enabled|file access/i,
    title: () => 'Built-in browser has extra permissions',
    preview: 'Web pages loaded inside the app have extra access',
    meaning:
      'An embedded web view inside the app enables features (like JavaScript or local file access) that require careful handling to stay safe.',
    action:
      'Keep the app updated and avoid opening unknown links inside it. Developers should restrict web views to trusted HTTPS pages.',
  },
  {
    test: /hardcoded secret|api key|hardcoded password|private key|secret key/i,
    title: () => 'Possible password or key inside the app',
    preview: 'Text matching a key or secret pattern was found',
    meaning:
      'Automated scanning spotted text that looks like a hardcoded password, API key, or secret token packaged inside the app.',
    action:
      'Some matches are harmless public keys or sample strings. Developers should double-check and move private secrets to a secure server.',
  },
  {
    test: /\bsql\b|\brawquery\b|sqlite/i,
    title: () => 'Local database query needs review',
    preview: 'Checks how the app saves and searches local records',
    meaning:
      'The app builds database queries to read or write stored data. If user input is added without escaping, unexpected behaviour can occur.',
    action:
      'Usually an internal code check. Developers should always use safe parameterized queries instead of joining text together.',
  },
  {
    test: /dynamic code loading|dexclassloader|pathclassloader/i,
    title: () => 'Can load extra code at runtime',
    preview: 'Loads additional program files after installation',
    meaning:
      'The app contains Android tools capable of loading extra code files dynamically while running rather than bundling everything upfront.',
    action:
      'Large trusted apps sometimes use this for add-ons, while untrusted apps can misuse it. Only install apps from sources you trust.',
  },
  {
    test: /runtime\.exec|processbuilder|command execution|shell command/i,
    title: () => 'Can run low-level system commands',
    preview: 'Advanced capability often used for diagnostics or root checks',
    meaning:
      'The app includes code that can invoke system shell commands directly on the device.',
    action:
      'Legitimate tools sometimes use this for device checks. Review whether you trust the app and keep it up to date.',
  },
  {
    test: /\bclipboard\b/i,
    title: () => 'Uses the device clipboard',
    preview: 'Can read or copy text you copied elsewhere',
    meaning:
      'The app references Android clipboard tools, which can copy or paste text shared between apps.',
    action:
      'Modern Android notifies you when an app pastes from your clipboard. Avoid leaving passwords or OTPs copied unnecessarily.',
  },
  {
    test: /world[\s_-]*readable|world[\s_-]*writable|mode_world/i,
    title: () => 'Creates files with wide access',
    preview: 'Other apps could read or modify saved files',
    meaning:
      'A file-creation flag allows broader access than private app storage, which is discouraged on modern Android.',
    action:
      'Modern Android blocks most cross-app file sharing automatically. Developers should save private data in app-only storage.',
  },
  {
    test: /\btracker detected\b[:\s-]*(.*)/i,
    title: (m) => (m[1]?.trim() ? `Includes tracker: ${m[1].trim()}` : 'Includes an analytics or ad tracker'),
    preview: 'Collects usage, crash, or advertising data',
    meaning:
      'This app bundles a third-party library used for analytics, crash reporting, or advertising measurement.',
    action:
      'Trackers are very common in free apps. Review the app’s privacy settings and limit ad tracking in Android Settings if you prefer.',
  },
  {
    test: /\broot\b|\bemulator\b|tamper|anti-debug/i,
    title: () => 'Checks if the phone is modified or rooted',
    preview: 'Used to protect apps from tampering or emulators',
    meaning:
      'The app looks for signs that the phone is rooted, running in an emulator, or being inspected with debugging tools.',
    action:
      'This is generally a protective measure rather than a security flaw in the app itself.',
  },
  {
    test: /\bcertificate\b|\bjanus\b|sha1withrsa|debug certificate|signed with/i,
    title: () => 'App signing certificate note',
    preview: 'Concerns how the app proves its publisher identity',
    meaning:
      'Android uses a digital signature to verify an app has not been tampered with. This check flagged an older or weaker signature detail.',
    action:
      'Only install apps from official stores like Google Play. Developers should sign releases with modern v2/v3 signatures.',
  },
  {
    test: /\bpendingintent\b|\bimplicit intent\b|\bbroadcast\b/i,
    title: () => 'Shares messages with other apps',
    preview: 'Check that app-to-app messages stay restricted',
    meaning:
      'The app sends or schedules Android messages (intents) that other apps might receive if not locked to a specific destination.',
    action:
      'No action is usually required from users. Developers should make intents explicit and mark PendingIntents immutable when possible.',
  },
  {
    test: /\btemp file\b|\bcreateTempFile\b/i,
    title: () => 'Creates temporary files',
    preview: 'Short-lived files should stay inside private storage',
    meaning:
      'The app creates temporary working files. If placed in a shared area or not cleaned up, sensitive details could linger.',
    action:
      'Developers should store temporary files in the app’s private cache folder and delete them once done.',
  },
  {
    test: /^behaviour indicator:\s*(.+)/i,
    title: (m) => cleanSentenceTitle(m[1]),
    preview: 'Behaviour pattern worth reviewing, not proof of malware',
    meaning:
      'Quark Engine spotted a combination of Android actions inside the app that matches a known behaviour rule. Many legitimate apps trigger rules like this during normal work.',
    action:
      'Treat this as a clue to review alongside the app’s publisher and permissions — it does not prove the app is harmful.',
  },
]

const CATEGORY_COPY: Record<string, { meaning: string; action: string }> = {
  code: {
    meaning:
      'An automated code scanner flagged a pattern in this app’s source code that can create a security risk depending on how it is used.',
    action:
      'Install updates regularly and only use apps from publishers you trust. Developers can check Technical details below to review the exact code locations.',
  },
  manifest: {
    meaning:
      'A setting in the app’s main configuration file (AndroidManifest.xml) allows broader access or older compatibility than modern best practice recommends.',
    action:
      'Keep Android and the app updated. Developers should tighten the configuration listed in Technical details.',
  },
  network: {
    meaning:
      'This check relates to how the app connects over the internet and protects data while it travels between your phone and a server.',
    action:
      'Avoid sensitive tasks on open public Wi-Fi. Developers should enforce secure HTTPS connections everywhere.',
  },
  crypto: {
    meaning:
      'This check relates to how the app scrambles or verifies protected data. Older algorithms are easier to weaken over time.',
    action:
      'No action is needed from everyday users. Developers should upgrade to modern encryption and hashing standards.',
  },
  storage: {
    meaning:
      'This check relates to where and how the app saves files or information on your phone.',
    action:
      'Review the app’s storage permissions in Android Settings. Developers should keep private files inside app-only storage.',
  },
  webview: {
    meaning:
      'This check relates to a built-in web browser view inside the app that displays web pages.',
    action:
      'Be cautious opening untrusted links inside the app. Developers should restrict web views to trusted HTTPS pages.',
  },
  certificate: {
    meaning:
      'This check relates to the digital signature Android uses to confirm the app is genuine and unaltered.',
    action:
      'Stick to official app stores and keep updates enabled.',
  },
  tracker: {
    meaning:
      'The app includes a third-party SDK commonly used for analytics, crash logs, or advertising.',
    action:
      'Review the app’s privacy choices and Android ad settings if you want to limit tracking.',
  },
  behaviour: {
    meaning:
      'Behaviour analysis spotted a pair of Android actions that can be interesting for security review. Many normal apps also use these actions legitimately.',
    action:
      'Check if this behaviour makes sense for what the app does (for example, a messenger accessing contacts or network).',
  },
}

function cleanSentenceTitle(raw: string): string {
  const spaced = raw.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!spaced) return 'Security check flagged'
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

function isTechnicalDescription(desc: string): boolean {
  const trimmed = desc.trim()
  if (!trimmed) return true
  // MobSF code rules put raw "CWE-xxx: ...; M10: ..." strings in description.
  if (/^(CWE-\d+|M\d+:|MSTG-|MASVS-)/i.test(trimmed)) return true
  return false
}

export function summarizeEvidence(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null
  const text = raw.trim()
  if (text.startsWith('{') && text.endsWith('}')) {
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const keys = Object.keys(parsed)
        if (!keys.length) return null
        const sample = keys
          .slice(0, 3)
          .map((k) => k.split('/').pop() || k)
          .join(', ')
        const more = keys.length > 3 ? ` +${keys.length - 3} more` : ''
        return `Spotted in ${keys.length} code ${keys.length === 1 ? 'file' : 'files'} (${sample}${more})`
      }
    } catch {
      // Fall through to plain-text handling.
    }
  }
  if (text.startsWith('[') && text.endsWith(']')) {
    try {
      const parsed = JSON.parse(text) as unknown[]
      if (Array.isArray(parsed) && parsed.length) {
        return `Spotted ${parsed.length} ${parsed.length === 1 ? 'match' : 'matches'} inside the app.`
      }
    } catch {
      // Fall through.
    }
  }
  // If it's a compact single-line clue (not a giant JSON dump), show it cleanly.
  if (text.length <= 90 && !text.includes('{') && !text.includes('\n')) {
    return text
  }
  return 'Detailed code references are available in Technical details below.'
}

export function describeFinding(f: Finding): PlainFinding {
  const evidenceSummary = summarizeEvidence(f.evidence)
  const rawEvidence = f.evidence?.trim() ? f.evidence.trim() : null
  const desc = f.description?.trim() ?? ''
  const rec = f.recommendation?.trim() ?? ''
  const hasUsefulRec =
    rec.length > 0 &&
    !/review the flagged source code and apply secure coding practices/i.test(rec)

  for (const rule of RULES) {
    const match = f.title.match(rule.test)
    if (match) {
      const nextTitle = rule.title(match, f)
      return {
        title: nextTitle,
        preview: evidenceSummary ?? rule.preview,
        meaning: rule.meaning,
        action: hasUsefulRec ? rec : rule.action,
        evidenceSummary,
        rawEvidence,
        originalTitle: nextTitle.toLowerCase() !== f.title.trim().toLowerCase() ? f.title : null,
        technicalNote: desc || null,
      }
    }
  }

  const cat = (f.category || '').toLowerCase()
  const catFallback = CATEGORY_COPY[cat] ?? CATEGORY_COPY.code
  const prettyTitle = cleanSentenceTitle(f.title)
  const meaning = desc && !isTechnicalDescription(desc) ? desc : catFallback.meaning
  const action = hasUsefulRec ? rec : catFallback.action

  return {
    title: prettyTitle,
    preview: evidenceSummary ?? (meaning.length > 68 ? meaning.slice(0, 65).trimEnd() + '…' : meaning),
    meaning,
    action,
    evidenceSummary,
    rawEvidence,
    originalTitle: prettyTitle.toLowerCase() !== f.title.trim().toLowerCase() ? f.title : null,
    technicalNote: isTechnicalDescription(desc) && desc ? desc : null,
  }
}
