import { describeFinding } from './plainFindings'
import type { Finding } from './api'

export interface ShareCardInput {
  appName: string
  pkg: string
  version?: string
  appIcon?: string
  score: number | null
  grade: string | null
  riskLevel: string | null
  counts?: Record<string, number>
  findings: Finding[]
  grantedCount?: number
  timestamp: number
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const next = current ? `${current} ${word}` : word
    if (ctx.measureText(next).width <= maxWidth) {
      current = next
    } else {
      if (current) lines.push(current)
      current = word
      if (lines.length === maxLines - 1) break
    }
  }
  if (current) lines.push(current)
  if (lines.length > maxLines) return lines.slice(0, maxLines)
  return lines
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

export function buildShareSummaryText(input: ShareCardInput): string {
  const lines = [
    `AppCheck Security Card — ${input.appName}`,
    `Package: ${input.pkg}${input.version ? ` (v${input.version})` : ''}`,
  ]
  if (input.score !== null) {
    lines.push(
      `Risk score: ${input.score}/100 (0 = safest, 100 = highest)${input.grade ? ` · Grade ${input.grade}` : ''}${input.riskLevel ? ` · ${input.riskLevel} risk` : ''}`,
    )
  } else if (typeof input.grantedCount === 'number') {
    lines.push(`Permission snapshot: ${input.grantedCount} sensitive area(s) granted`)
  }
  if (input.findings.length) {
    lines.push('', 'Top findings:')
    input.findings.slice(0, 3).forEach((f, idx) => {
      const info = describeFinding(f)
      lines.push(`${idx + 1}. [${f.severity}] ${info.title}`)
    })
  }
  lines.push('', `Inspected on ${new Date(input.timestamp).toLocaleString()} with AppCheck`)
  return lines.join('\n')
}

export async function renderShareCardDataUrl(input: ShareCardInput): Promise<string> {
  const W = 1080
  const H = 1350
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')

  // Brushed anodized sapphire-slate background
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#1f293d')
  bg.addColorStop(0.5, '#131926')
  bg.addColorStop(1, '#0b0f18')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  const glow = ctx.createRadialGradient(W * 0.5, 220, 40, W * 0.5, 220, 560)
  glow.addColorStop(0, 'rgba(59, 130, 246, 0.25)')
  glow.addColorStop(1, 'rgba(59, 130, 246, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)

  // Outer machined plate
  drawRoundedRect(ctx, 48, 48, W - 96, H - 96, 44)
  ctx.fillStyle = '#182030'
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(255,255,255,0.16)'
  ctx.stroke()

  // Corner bezel rivets
  for (const [rx, ry] of [
    [92, 92],
    [W - 92, 92],
    [92, H - 92],
    [W - 92, H - 92],
  ]) {
    ctx.beginPath()
    ctx.arc(rx, ry, 8, 0, Math.PI * 2)
    ctx.fillStyle = '#64748b'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(rx - 2, ry - 2, 3, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.fill()
  }

  // Brand top row
  ctx.fillStyle = '#e0a14e'
  ctx.font = '700 22px Inter, system-ui, sans-serif'
  ctx.fillText('APPCHECK SECURITY CARD', 120, 118)
  ctx.fillStyle = '#94a3b8'
  ctx.textAlign = 'right'
  ctx.font = '600 20px Inter, system-ui, sans-serif'
  ctx.fillText(new Date(input.timestamp).toLocaleDateString(), W - 120, 118)
  ctx.textAlign = 'left'

  // App icon + name block
  const iconX = 120
  const iconY = 166
  drawRoundedRect(ctx, iconX, iconY, 128, 128, 30)
  ctx.fillStyle = '#2563eb'
  ctx.fill()
  if (input.appIcon) {
    const img = await loadImage(input.appIcon)
    if (img) {
      ctx.save()
      drawRoundedRect(ctx, iconX, iconY, 128, 128, 30)
      ctx.clip()
      ctx.drawImage(img, iconX, iconY, 128, 128)
      ctx.restore()
    }
  } else {
    ctx.fillStyle = '#ffffff'
    ctx.font = '800 56px Inter, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText((input.appName || 'A').charAt(0).toUpperCase(), iconX + 64, iconY + 84)
    ctx.textAlign = 'left'
  }
  ctx.lineWidth = 3
  drawRoundedRect(ctx, iconX, iconY, 128, 128, 30)
  ctx.strokeStyle = 'rgba(255,255,255,0.28)'
  ctx.stroke()

  ctx.fillStyle = '#f8fafc'
  ctx.font = '800 50px Inter, system-ui, sans-serif'
  const titleLines = wrapText(ctx, input.appName, W - 380, 1)
  ctx.fillText(titleLines[0] || 'App', 278, 224)
  ctx.fillStyle = '#cbd5e1'
  ctx.font = '500 24px ui-monospace, monospace'
  const pkgLines = wrapText(ctx, input.pkg, W - 380, 1)
  ctx.fillText(pkgLines[0] || '', 278, 266)
  if (input.version) {
    ctx.fillStyle = '#94a3b8'
    ctx.font = '600 22px Inter, system-ui, sans-serif'
    ctx.fillText(`Version ${input.version}`, 278, 298)
  }

  // Score Dial Plate
  drawRoundedRect(ctx, 108, 344, W - 216, 360, 32)
  ctx.fillStyle = '#111622'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(255,255,255,0.1)'
  ctx.stroke()

  const cx = W / 2
  const cy = 582
  const r = 152

  ctx.beginPath()
  ctx.arc(cx, cy, r, Math.PI, Math.PI * 2)
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'
  ctx.lineWidth = 26
  ctx.lineCap = 'round'
  ctx.stroke()

  if (input.score !== null) {
    const pct = Math.max(0, Math.min(100, input.score)) / 100
    const grad = ctx.createLinearGradient(cx - r, cy, cx + r, cy)
    grad.addColorStop(0, '#22c55e')
    grad.addColorStop(0.5, '#f59e0b')
    grad.addColorStop(1, '#ef4444')
    ctx.beginPath()
    ctx.arc(cx, cy, r, Math.PI, Math.PI + Math.PI * pct)
    ctx.strokeStyle = grad
    ctx.lineWidth = 26
    ctx.lineCap = 'round'
    ctx.stroke()

    ctx.textAlign = 'center'
    ctx.fillStyle = '#f8fafc'
    ctx.font = '800 98px Inter, system-ui, sans-serif'
    ctx.fillText(String(input.score), cx, 570)
    ctx.fillStyle = '#94a3b8'
    ctx.font = '600 26px Inter, system-ui, sans-serif'
    ctx.fillText('RISK SCORE / 100 · 0 = SAFEST', cx, 616)

    const verdict = [
      input.grade ? `Grade ${input.grade}` : '',
      input.riskLevel ? `${input.riskLevel} risk` : '',
    ]
      .filter(Boolean)
      .join(' · ')
    if (verdict) {
      ctx.fillStyle = '#e0a14e'
      ctx.font = '700 28px Inter, system-ui, sans-serif'
      ctx.fillText(verdict, cx, 666)
    }
  } else {
    ctx.textAlign = 'center'
    ctx.fillStyle = '#f8fafc'
    ctx.font = '800 44px Inter, system-ui, sans-serif'
    ctx.fillText('Permission Snapshot', cx, 535)
    ctx.fillStyle = '#94a3b8'
    ctx.font = '500 24px Inter, system-ui, sans-serif'
    ctx.fillText(
      typeof input.grantedCount === 'number'
        ? `${input.grantedCount} sensitive permission area(s) granted`
        : 'Run 3-engine scan for full risk score',
      cx,
      588,
    )
  }
  ctx.textAlign = 'left'

  // Severity counts strip
  if (input.counts) {
    const pills = [
      ['Critical', '#dc2626', input.counts.Critical ?? 0],
      ['High', '#ef4444', input.counts.High ?? 0],
      ['Medium', '#f59e0b', input.counts.Medium ?? 0],
      ['Low', '#3b82f6', input.counts.Low ?? 0],
    ] as const
    let px = 108
    const py = 740
    for (const [label, col, val] of pills) {
      drawRoundedRect(ctx, px, py, 200, 74, 18)
      ctx.fillStyle = '#111622'
      ctx.fill()
      ctx.lineWidth = 2
      ctx.strokeStyle = val > 0 ? col : 'rgba(255,255,255,0.08)'
      ctx.stroke()
      ctx.fillStyle = col
      ctx.font = '800 32px Inter, system-ui, sans-serif'
      ctx.fillText(String(val), px + 24, py + 48)
      ctx.fillStyle = '#cbd5e1'
      ctx.font = '600 21px Inter, system-ui, sans-serif'
      ctx.fillText(label, px + 88, py + 46)
      px += 221
    }
  }

  // Top findings section
  ctx.fillStyle = '#e0a14e'
  ctx.font = '700 22px Inter, system-ui, sans-serif'
  ctx.fillText('TOP HIGHLIGHTS', 108, 876)

  const topItems = input.findings.slice(0, 3)
  let fy = 906
  if (!topItems.length) {
    drawRoundedRect(ctx, 108, fy, W - 216, 110, 22)
    ctx.fillStyle = '#111622'
    ctx.fill()
    ctx.fillStyle = '#cbd5e1'
    ctx.font = '600 26px Inter, system-ui, sans-serif'
    ctx.fillText('No static code findings recorded yet.', 142, fy + 64)
  } else {
    for (const f of topItems) {
      const info = describeFinding(f)
      drawRoundedRect(ctx, 108, fy, W - 216, 98, 20)
      ctx.fillStyle = '#111622'
      ctx.fill()
      const barCol =
        f.severity === 'Critical' || f.severity === 'High'
          ? '#ef4444'
          : f.severity === 'Medium'
            ? '#f59e0b'
            : '#3b82f6'
      drawRoundedRect(ctx, 108, fy, 12, 98, 6)
      ctx.fillStyle = barCol
      ctx.fill()

      ctx.fillStyle = barCol
      ctx.font = '700 20px Inter, system-ui, sans-serif'
      ctx.fillText(f.severity.toUpperCase(), 144, fy + 38)
      ctx.fillStyle = '#f8fafc'
      ctx.font = '700 26px Inter, system-ui, sans-serif'
      const line = wrapText(ctx, info.title, W - 310, 1)[0] || info.title
      ctx.fillText(line, 144, fy + 72)
      fy += 116
    }
  }

  // Footer
  ctx.fillStyle = '#94a3b8'
  ctx.font = '600 22px Inter, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('Static analysis by MobSF · Androguard · Quark Engine · AppCheck', cx, H - 90)

  return canvas.toDataURL('image/png')
}
