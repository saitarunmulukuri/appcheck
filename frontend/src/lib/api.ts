export interface Scan {
  scan_id: string
  sha256: string
  filename: string
  size_bytes: number
  status: string
  application_name: string | null
  package_name: string | null
  version_name: string | null
  version_code: number | null
  created_at: string
  updated_at: string
}

export interface ScanList {
  items: Scan[]
  total: number
  page: number
  page_size: number
}

export interface Finding {
  id: number
  scan_id: string
  title: string
  description: string
  severity: string
  confidence: string
  category: string
  masvs_category: string | null
  evidence: string | null
  file_path: string | null
  recommendation: string | null
  verification_status: string
  source: string
}

export interface FindingList {
  items: Finding[]
  total: number
  page: number
  page_size: number
  severity_counts: Record<string, number>
}

export interface TriggeringFinding {
  id: number
  severity: string
  title: string
}

export interface Summary {
  scan_id: string
  label: string
  risk_level: string
  severity_counts: Record<string, number>
  triggering_findings: TriggeringFinding[]
}

export interface PublicConfig {
  max_apk_size_bytes: number
}

// Same origin in development: Vite proxies /api and /health to the backend.
const API_BASE: string = import.meta.env.VITE_API_BASE ?? ''

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init)
  if (!response.ok) {
    const body = await response.text()
    throw new Error(`HTTP ${response.status}: ${body.slice(0, 300)}`)
  }
  return (await response.json()) as T
}

export function uploadApk(file: File): Promise<Scan> {
  const form = new FormData()
  form.append('file', file)
  return request('/api/v1/scans', { method: 'POST', body: form })
}

export function listScans(): Promise<ScanList> {
  return request('/api/v1/scans?page_size=50')
}

export function getScan(scanId: string): Promise<Scan> {
  return request(`/api/v1/scans/${scanId}`)
}

export function getSummary(scanId: string): Promise<Summary> {
  return request(`/api/v1/scans/${scanId}/summary`)
}

export function getConfig(): Promise<PublicConfig> {
  return request('/api/v1/config')
}

export function getFindings(scanId: string, severity?: string): Promise<FindingList> {
  const filter = severity ? `&severity=${severity}` : ''
  return request(`/api/v1/scans/${scanId}/findings?page_size=100${filter}`)
}

export function isTerminal(status: string): boolean {
  return status === 'Completed' || status === 'Failed'
}

export function statusState(status: string): 'queued' | 'scanning' | 'completed' | 'failed' {
  if (status === 'Queued') {
    return 'queued'
  }
  if (status === 'Completed') {
    return 'completed'
  }
  if (status === 'Failed') {
    return 'failed'
  }
  return 'scanning'
}
