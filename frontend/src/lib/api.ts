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

const API_BASE: string = import.meta.env.VITE_API_BASE ?? 'http://127.0.0.1:8000'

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

export function getFindings(scanId: string, severity?: string): Promise<FindingList> {
  const filter = severity ? `&severity=${severity}` : ''
  return request(`/api/v1/scans/${scanId}/findings?page_size=100${filter}`)
}
