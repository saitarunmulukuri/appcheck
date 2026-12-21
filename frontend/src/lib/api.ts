import { extractApiKey } from './env'

export interface SeverityCounts {
  Critical?: number
  High?: number
  Medium?: number
  Low?: number
  Info?: number
  [level: string]: number | undefined
}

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
  error?: string | null
  severity_counts?: SeverityCounts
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

export interface PaymentRuleResult {
  id: string
  title: string
  masvs: string
  support: string
  status: string
  finding_ids: number[]
}

export interface PaymentAssessment {
  scan_id: string
  label: string
  rules: PaymentRuleResult[]
  masvs_coverage: Record<string, number>
}

export interface PublicConfig {
  max_apk_size_bytes: number
}

export interface AppOverview {
  key: string
  name: string
  package_name: string | null
  latest_scan: Scan
  scan_count: number
  latest_completed_scan: Scan | null
  risk_level: string | null
  severity_counts: Record<string, number>
}

export interface Overview {
  scans_total: number
  scans_completed: number
  scans_active: number
  scans_failed: number
  apps_total: number
  severity_counts: Record<string, number>
  recent_scans: Scan[]
  apps: AppOverview[]
  evidence: {
    imports: number
    transactions: number
    indicators: number
  }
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

export interface TransactionMatch {
  link_id: number
  match_type: string
  confidence: string
  transaction: Transaction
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

export interface RuleSetting {
  rule_id: string
  title: string
  description: string
  recommendation: string
  enabled: boolean
  updated_at: string
}

export interface CorrelateResult {
  links_created: number
}

export interface HealthStatus {
  live: boolean
  ready: boolean
  checks: Record<string, string>
}

// Same origin in development: Vite proxies /api and /health to the backend.
const API_BASE: string =
  import.meta.env.VITE_BUNDLED_ANDROID === '1' ? '' : (import.meta.env.VITE_API_BASE ?? '')

/** The API origin this browser talks to (empty VITE_API_BASE means same origin). */
export function apiEndpoint(): string {
  if (API_BASE) {
    return API_BASE
  }
  return typeof window === 'undefined' ? '' : window.location.origin
}
const API_KEY_STORAGE = 'payshield-api-key'
const REQUEST_TIMEOUT_MS = 30_000

export class ApiError extends Error {
  status: number
  detail: unknown

  constructor(status: number, message: string, detail?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message
  }
  return fallback
}

function safeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') {
      return null
    }
    const storage = window.localStorage
    if (!storage) {
      return null
    }
    const probe = '__payshield_probe__'
    storage.setItem(probe, '1')
    storage.removeItem(probe)
    return storage
  } catch {
    return null
  }
}

export function getStoredApiKey(): string {
  try {
    const stored = safeStorage()?.getItem(API_KEY_STORAGE) ?? ''
    if (!stored) {
      return ''
    }
    // Tolerate values saved by older builds (quotes, a whole .env line, stray whitespace).
    return extractApiKey(stored)?.key ?? stored.trim()
  } catch {
    return ''
  }
}

/** Store the shared key in this browser. Returns false when storage is unavailable. */
export function storeApiKey(value: string): boolean {
  const storage = safeStorage()
  if (!storage) {
    return false
  }
  const key = value.trim()
  try {
    if (key) {
      storage.setItem(API_KEY_STORAGE, key)
    } else {
      storage.removeItem(API_KEY_STORAGE)
    }
    return true
  } catch {
    return false
  }
}

function authHeaders(): Record<string, string> {
  const key = getStoredApiKey()
  return key ? { 'X-API-Key': key } : {}
}

function extractDetail(payload: unknown): { message: string | null; detail: unknown } {
  if (typeof payload === 'string') {
    const trimmed = payload.trim()
    return { message: trimmed || null, detail: payload }
  }
  if (!payload || typeof payload !== 'object') {
    return { message: null, detail: payload }
  }
  const record = payload as Record<string, unknown>
  const detail = 'detail' in record ? record.detail : undefined
  if (typeof detail === 'string') {
    return { message: detail, detail }
  }
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (
          item &&
          typeof item === 'object' &&
          typeof (item as { msg?: unknown }).msg === 'string'
        ) {
          return (item as { msg: string }).msg
        }
        return null
      })
      .filter((value): value is string => Boolean(value))
    return { message: messages.length > 0 ? messages.join('; ') : null, detail }
  }
  if (detail && typeof detail === 'object') {
    const nested = detail as Record<string, unknown>
    if (typeof nested.message === 'string') {
      return { message: nested.message, detail }
    }
    return { message: null, detail }
  }
  if (typeof record.message === 'string') {
    return { message: record.message, detail: payload }
  }
  return { message: null, detail }
}

function fallbackMessage(status: number): string {
  if (status === 401) {
    return 'API key is missing or invalid.'
  }
  if (status === 403) {
    return 'You are not allowed to perform this action.'
  }
  if (status === 404) {
    return 'The requested item was not found.'
  }
  if (status === 409) {
    return 'This item already exists.'
  }
  if (status === 413) {
    return 'The file is too large.'
  }
  if (status === 415) {
    return 'This file type is not supported.'
  }
  if (status === 422) {
    return 'The request could not be processed. Check the values and try again.'
  }
  if (status === 429) {
    return 'Too many requests. Wait a moment and try again.'
  }
  if (status === 503) {
    return 'The service is temporarily unavailable. Try again shortly.'
  }
  if (status >= 500) {
    return 'The PayShield API ran into a server error. Try again.'
  }
  return `Request failed (HTTP ${status}).`
}

function buildApiError(status: number, bodyText: string): ApiError {
  let payload: unknown = bodyText
  if (bodyText) {
    try {
      payload = JSON.parse(bodyText)
    } catch {
      payload = bodyText
    }
  }
  const { message, detail } = extractDetail(payload)
  const isJsonDetail = typeof payload === 'object' && payload !== null && 'detail' in payload
  let friendly: string
  if (status === 401) {
    friendly = 'API key is missing or invalid.'
  } else if (message && (isJsonDetail || status < 500)) {
    friendly = message
  } else if (message && status >= 500 && detail !== 'Internal Server Error') {
    friendly = message
  } else {
    friendly = fallbackMessage(status)
  }
  return new ApiError(status, friendly, detail)
}

async function toApiError(response: Response): Promise<ApiError> {
  let text = ''
  try {
    text = await response.text()
  } catch {
    text = ''
  }
  return buildApiError(response.status, text)
}

function networkError(): ApiError {
  return new ApiError(
    0,
    'Cannot reach the PayShield API. Check your connection and try again.',
    null,
  )
}

export async function requestText(path: string): Promise<string> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      headers: authHeaders(),
      signal: AbortSignal.timeout ? AbortSignal.timeout(REQUEST_TIMEOUT_MS) : undefined,
    })
  } catch (error) {
    if (error instanceof ApiError) {
      throw error
    }
    throw networkError()
  }
  if (!response.ok) {
    throw await toApiError(response)
  }
  return response.text()
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        ...authHeaders(),
        ...((init?.headers as Record<string, string> | undefined) ?? {}),
      },
    })
  } catch (error) {
    if (error instanceof ApiError) {
      throw error
    }
    throw networkError()
  }
  const text = await response.text()
  if (!response.ok) {
    throw buildApiError(response.status, text)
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

async function requestNoContent(
  path: string,
  init: RequestInit,
  allowNotFoundStatuses: number[] = [404],
): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        ...authHeaders(),
        ...((init.headers as Record<string, string> | undefined) ?? {}),
      },
    })
  } catch (error) {
    if (error instanceof ApiError) {
      throw error
    }
    throw networkError()
  }
  if (!response.ok && !allowNotFoundStatuses.includes(response.status)) {
    throw await toApiError(response)
  }
}

export function uploadApk(file: File, onProgress?: (percent: number) => void): Promise<Scan> {
  return new Promise<Scan>((resolve, reject) => {
    if (typeof XMLHttpRequest === 'undefined') {
      const form = new FormData()
      form.append('file', file)
      request<Scan>('/api/v1/scans', { method: 'POST', body: form }).then(resolve).catch(reject)
      return
    }
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${API_BASE}/api/v1/scans`)
    const key = getStoredApiKey()
    if (key) {
      xhr.setRequestHeader('X-API-Key', key)
    }
    xhr.upload.onprogress = (event) => {
      if (onProgress && event.lengthComputable && event.total > 0) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)))
      }
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as Scan)
          onProgress?.(100)
        } catch {
          reject(new Error('The API returned a non-JSON response to the upload. Try again.'))
        }
        return
      }
      reject(buildApiError(xhr.status, xhr.responseText))
    }
    xhr.onerror = () => {
      reject(
        new ApiError(
          0,
          'Cannot reach the PayShield API. Check your connection and try again.',
          null,
        ),
      )
    }
    xhr.ontimeout = () => {
      reject(new ApiError(0, 'The upload timed out. Check your connection and try again.', null))
    }
    xhr.onabort = () => {
      reject(new ApiError(0, 'The upload was cancelled.', null))
    }
    const form = new FormData()
    form.append('file', file)
    xhr.send(form)
  })
}

export interface ScanListParams {
  page?: number
  pageSize?: number
  status?: string
  sort?: 'created_at' | '-created_at'
}

export function listScans(params: ScanListParams = {}): Promise<ScanList> {
  const query = new URLSearchParams()
  query.set('page', String(params.page ?? 1))
  query.set('page_size', String(params.pageSize ?? 50))
  if (params.status) {
    query.set('status', params.status)
  }
  if (params.sort) {
    query.set('sort', params.sort)
  }
  return request(`/api/v1/scans?${query.toString()}`)
}

export function getScan(scanId: string): Promise<Scan> {
  return request(`/api/v1/scans/${encodeURIComponent(scanId)}`)
}

export function getSummary(scanId: string): Promise<Summary> {
  return request(`/api/v1/scans/${encodeURIComponent(scanId)}/summary`)
}

export function getAssessment(scanId: string): Promise<PaymentAssessment> {
  return request(`/api/v1/scans/${encodeURIComponent(scanId)}/assessment`)
}

export function getConfig(): Promise<PublicConfig> {
  return request('/api/v1/config')
}

/**
 * Check a candidate key against the running API before storing it.
 * Resolves when the API accepts the key; throws an ApiError otherwise.
 */
export async function validateApiKey(candidate: string): Promise<void> {
  const key = candidate.trim()
  if (!key) {
    throw new ApiError(401, 'Enter an API key first.', null)
  }
  let response: Response
  try {
    response = await fetch(`${API_BASE}/api/v1/config`, {
      headers: { 'X-API-Key': key },
      signal: AbortSignal.timeout ? AbortSignal.timeout(REQUEST_TIMEOUT_MS) : undefined,
    })
  } catch {
    throw networkError()
  }
  if (!response.ok) {
    throw await toApiError(response)
  }
  const payload = (await response.json().catch(() => null)) as {
    max_apk_size_bytes?: unknown
  } | null
  if (!payload || typeof payload.max_apk_size_bytes !== 'number') {
    throw new ApiError(
      0,
      `The service at ${API_BASE || window.location.origin} did not answer like the PayShield API. Check the API address.`,
      null,
    )
  }
}

export function getOverview(): Promise<Overview> {
  return request('/api/v1/overview')
}

export function deleteScan(scanId: string): Promise<void> {
  return requestNoContent(`/api/v1/scans/${encodeURIComponent(scanId)}`, { method: 'DELETE' })
}

export function deleteEvidence(evidenceId: string): Promise<void> {
  return requestNoContent(`/api/v1/evidence/${encodeURIComponent(evidenceId)}`, {
    method: 'DELETE',
  })
}

export interface EvidenceListParams {
  page?: number
  pageSize?: number
}

export function listEvidence(params: EvidenceListParams = {}): Promise<EvidenceList> {
  const query = new URLSearchParams()
  query.set('page', String(params.page ?? 1))
  query.set('page_size', String(params.pageSize ?? 50))
  return request(`/api/v1/evidence?${query.toString()}`)
}

export function getEvidence(evidenceId: string): Promise<Evidence> {
  return request(`/api/v1/evidence/${encodeURIComponent(evidenceId)}`)
}

export function importStatement(file: File): Promise<Evidence> {
  const form = new FormData()
  form.append('file', file)
  return request('/api/v1/evidence', { method: 'POST', body: form })
}

export function getCustody(evidenceId: string): Promise<CustodyEvent[]> {
  return request(`/api/v1/evidence/${encodeURIComponent(evidenceId)}/custody`)
}

export interface TransactionFilters {
  direction?: string
  counterparty?: string
  minAmountMinor?: number
  maxAmountMinor?: number
  page?: number
  pageSize?: number
}

export function getTransactions(
  evidenceId: string,
  filters: TransactionFilters = {},
): Promise<TransactionList> {
  const params = new URLSearchParams({ page_size: String(filters.pageSize ?? 100) })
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
  return request(
    `/api/v1/evidence/${encodeURIComponent(evidenceId)}/transactions?${params.toString()}`,
  )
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

export function getMatches(transactionId: number): Promise<TransactionMatch[]> {
  return request(`/api/v1/transactions/${transactionId}/matches`)
}

export function getFlags(evidenceId: string): Promise<FraudFlag[]> {
  return request(`/api/v1/evidence/${encodeURIComponent(evidenceId)}/flags`)
}

export function correlateEvidence(evidenceId: string): Promise<CorrelateResult> {
  return request(`/api/v1/evidence/${encodeURIComponent(evidenceId)}/correlate`, {
    method: 'POST',
  })
}

export function getEvidenceReportHtml(evidenceId: string): Promise<string> {
  return requestText(`/api/v1/evidence/${encodeURIComponent(evidenceId)}/report`)
}

export function getEvidenceReportJson(evidenceId: string): Promise<unknown> {
  return request(`/api/v1/evidence/${encodeURIComponent(evidenceId)}/report.json`)
}

export function getRules(): Promise<RuleSetting[]> {
  return request('/api/v1/rules')
}

export function updateRule(ruleId: string, enabled: boolean): Promise<RuleSetting> {
  return request(`/api/v1/rules/${encodeURIComponent(ruleId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  })
}

export function getFindings(scanId: string, severity?: string): Promise<FindingList> {
  const filter = severity ? `&severity=${encodeURIComponent(severity)}` : ''
  return request(`/api/v1/scans/${encodeURIComponent(scanId)}/findings?page_size=100${filter}`)
}

/** Fetch every page of a scan's findings (used for reports and diffing). */
export async function getAllFindings(scanId: string): Promise<FindingList> {
  const first = await getFindings(scanId)
  const items = [...first.items]
  let page = 2
  while (items.length < first.total) {
    const next = await request<FindingList>(
      `/api/v1/scans/${encodeURIComponent(scanId)}/findings?page_size=100&page=${page}`,
    )
    if (next.items.length === 0) {
      break
    }
    items.push(...next.items)
    page += 1
  }
  return {
    items,
    total: Math.max(first.total, items.length),
    page: 1,
    page_size: items.length || first.page_size,
    severity_counts: first.severity_counts,
  }
}

export async function getHealthStatus(): Promise<HealthStatus> {
  let live = false
  let ready = false
  let checks: Record<string, string> = {}
  try {
    const response = await fetch(`${API_BASE}/health/live`)
    live = response.ok
  } catch {
    live = false
  }
  try {
    const response = await fetch(`${API_BASE}/health/ready`)
    const text = await response.text()
    let body: unknown = null
    try {
      body = JSON.parse(text)
    } catch {
      body = null
    }
    ready = response.ok
    if (body && typeof body === 'object') {
      const record = body as Record<string, unknown>
      const rawChecks =
        record.checks && typeof record.checks === 'object'
          ? record.checks
          : record.detail &&
              typeof record.detail === 'object' &&
              (record.detail as Record<string, unknown>).checks &&
              typeof (record.detail as Record<string, unknown>).checks === 'object'
            ? ((record.detail as Record<string, unknown>).checks as Record<string, unknown>)
            : null
      if (rawChecks) {
        checks = Object.fromEntries(
          Object.entries(rawChecks).map(([name, value]) => [name, String(value)]),
        )
      }
    }
  } catch {
    ready = false
  }
  return { live, ready, checks }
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
