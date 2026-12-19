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

export interface Evidence {
  id: string
  sha256: string
  original_filename: string
  content_type: string
  size_bytes: number
  status: string
  error: string | null
  row_count: number | null
  created_at: string
  updated_at: string
}

export interface EvidenceList {
  items: Evidence[]
  total: number
  page: number
  page_size: number
}

export interface CustodyEvent {
  id: number
  action: string
  actor: string
  detail: string | null
  created_at: string
}

export interface Transaction {
  id: number
  occurred_date: string
  occurred_time: string | null
  source_app: string
  counterparty: string
  direction: string
  amount_minor: number
  currency: string
  upi_reference: string | null
  status_text: string | null
  row_number: number
  parse_confidence: string
  transaction_id: string | null
  verification_status: string
  evidence_source: string
}

export interface TransactionDetail {
  transaction: Transaction
  evidence: Evidence
  custody: CustodyEvent[]
}

export interface TransactionList {
  items: Transaction[]
  total: number
  page: number
  page_size: number
}

export interface FraudFlag {
  id: number
  rule_id: string
  rule_title: string
  recommendation: string
  confidence: string
  evidence: string | null
  status: string
  transaction: Transaction
}

// Same origin in development: Vite proxies /api and /health to the backend.
const API_BASE: string = import.meta.env.VITE_API_BASE ?? ''
const API_KEY_STORAGE = 'payshield-api-key'

export function getStoredApiKey(): string {
  return window.localStorage.getItem(API_KEY_STORAGE) ?? ''
}

export function storeApiKey(value: string): void {
  window.localStorage.setItem(API_KEY_STORAGE, value)
}

function authHeaders(): Record<string, string> {
  const key = getStoredApiKey()
  return key ? { 'X-API-Key': key } : {}
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...authHeaders(),
      ...((init?.headers as Record<string, string> | undefined) ?? {}),
    },
  })
  const text = await response.text()
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`)
  }
  try {
    return JSON.parse(text) as T
  } catch {
    throw new Error(
      `The API at ${API_BASE || window.location.origin} returned a non-JSON response ` +
        `(HTTP ${response.status}). Is the backend reachable from this page?`,
    )
  }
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

export async function deleteScan(scanId: string): Promise<void> {
  const response = await fetch(`${API_BASE}/api/v1/scans/${scanId}`, {
    method: 'DELETE',
    headers: authHeaders(),
  })
  if (!response.ok && response.status !== 404) {
    throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`)
  }
}

export async function deleteEvidence(evidenceId: string): Promise<void> {
  const response = await fetch(`${API_BASE}/api/v1/evidence/${evidenceId}`, {
    method: 'DELETE',
    headers: authHeaders(),
  })
  if (!response.ok && response.status !== 404) {
    throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`)
  }
}

export function listEvidence(): Promise<EvidenceList> {
  return request('/api/v1/evidence?page_size=50')
}

export function importStatement(file: File): Promise<Evidence> {
  const form = new FormData()
  form.append('file', file)
  return request('/api/v1/evidence', { method: 'POST', body: form })
}

export function getCustody(evidenceId: string): Promise<CustodyEvent[]> {
  return request(`/api/v1/evidence/${evidenceId}/custody`)
}

export interface TransactionFilters {
  direction?: string
  counterparty?: string
  minAmountMinor?: number
  maxAmountMinor?: number
  page?: number
}

export function getTransactions(
  evidenceId: string,
  filters: TransactionFilters = {},
): Promise<TransactionList> {
  const params = new URLSearchParams({ page_size: '100' })
  if (filters.direction) {
    params.set('direction', filters.direction)
  }
  if (filters.counterparty) {
    params.set('counterparty', filters.counterparty)
  }
  if (filters.minAmountMinor !== undefined) {
    params.set('min_amount', String(filters.minAmountMinor))
  }
  if (filters.maxAmountMinor !== undefined) {
    params.set('max_amount', String(filters.maxAmountMinor))
  }
  if (filters.page !== undefined) {
    params.set('page', String(filters.page))
  }
  return request(`/api/v1/evidence/${evidenceId}/transactions?${params.toString()}`)
}

export function formatAmount(amountMinor: number): string {
  return (amountMinor / 100).toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
  })
}

export function getTransactionDetail(transactionId: number): Promise<TransactionDetail> {
  return request(`/api/v1/transactions/${transactionId}`)
}

export function getFlags(evidenceId: string): Promise<FraudFlag[]> {
  return request(`/api/v1/evidence/${evidenceId}/flags`)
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
