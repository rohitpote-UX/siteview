import { ApiError, NetworkError } from './api'

/**
 * Our own team's connection. Nothing here is shared with a company login: another token, never cached on the phone,
 * and kept only until the tab is closed.
 */
export interface AdminMe { id: number; name: string; email: string; role: 'full' | 'setup'; is_active: boolean }
export interface FeatureInfo { group: string; name: string; about: string; needs: string[] }
export interface Catalogue {
  groups: Record<string, string>; features: Record<string, FeatureInfo>; core: string[]
  kinds: Record<string, { name: string; features: string[]; stages: [string, number][] | null }>
  stages: [string, number][]; bill_limit: number; bill_reading_ready: boolean; signup: boolean; support_phone: string | null
  plans: Pick<Plan, 'id' | 'name' | 'about' | 'features' | 'max_users' | 'max_projects' | 'bill_limit'>[]
}
/** Prices come only with /plans, which is for full admins. */
export interface Plan { id: number; name: string; about: string | null; price: number | null; price_every: Every; features: string[]; max_users: number | null; max_projects: number | null; bill_limit: number | null; is_active: boolean; clients: number }
export interface Start { done: number; total: number; next: string | null; steps?: { key: string; name: string; at: string | null }[] }
export type NoteKind = 'call' | 'visit' | 'message' | 'note'
export interface Diary { next_call_on: string | null; notes: { id: number; kind: NoteKind; body: string; next_on: string | null; created_at: string; admin: string | null }[] }
export type State = 'active' | 'read_only' | 'closed'
interface Usage { users: number; clients: number; projects: number; changes_30: number; reports_30: number; bills_read: number; last_seen: string | null }
export interface CompanyRow extends Usage { id: number; is_test: boolean; next_call_on: string | null; start: Start; name: string; city: string | null; kind: string | null; created_at: string; ends_on: string | null; state: State; features: number; owner: { name: string; phone: string | null } | null }
export interface LogRow { id: number; action: string; subject: string | null; details: Record<string, unknown> | null; created_at: string; admin: string | null; company: string | null; business_id: number | null }
export interface Company {
  id: number; is_test: boolean; name: string; city: string | null; gstin: string | null; kind: string | null; status: State; state: State; max_users: number | null; max_projects: number | null; bill_limit: number | null; admin_note: string | null
  stages: [string, number][] | null; created_at: string; ends_on: string | null; features: string[]; bill_reading_agreed: boolean
  owners: { id: number; name: string; email: string; phone: string | null; is_active: boolean }[]; usage: Usage; logs: LogRow[]; start: Start; plan: { id: number; name: string; features: string[] } | null
}

// ---- Our own money. The server gives these to full admins only. Paise. ----
export type Every = 'month' | 'quarter' | 'half' | 'year'
export interface Paid {
  id: number; business_id: number; company: string | null; gstin: string | null; is_test: boolean; purpose: 'plan' | 'setup' | 'other'; amount: number; gst: number; paid_on: string; covers_until: string | null
  method: string; reference: string | null; note: string | null; void_at: string | null; void_reason: string | null; admin: string | null
}
export interface CompanyMoney { price: number | null; price_every: Every; is_test: boolean; ends_on: string | null; payments: Paid[] }
export interface DueRow { id: number; name: string; price: number | null; price_every: Every; ends_on: string | null; owner: { name: string; phone: string | null } | null; last_seen?: string | null; next_call_on?: string; start?: Start }
export interface Summary {
  clients: { total: number; active: number; paying: number; read_only: number; closed: number; new_month: number; new_year: number; test: number }
  revenue: { month: number; last_month_same_days: number; last_month: number; year: number; year_from: string; year_gst: number; all: number }
  monthly: number; months: { month: string; revenue: number; new: number }[]
  overdue: DueRow[]; renewals: DueRow[]; no_price: DueRow[]; no_end: DueRow[]; quiet: DueRow[]; calls: DueRow[]; stuck: DueRow[]; plans: { name: string; n: number }[]
  top: { id: number; name: string; amount: number }[]; kinds: { kind: string | null; n: number }[]
}

const KEY = 'sv.admin'
const read = (): { token: string; admin: AdminMe } | null => JSON.parse(sessionStorage.getItem(KEY) ?? 'null')
const subs = new Set<() => void>()
let now = read()
export const adminSession = {
  get: () => now,
  set(s: typeof now) {
    now = s
    if (s) sessionStorage.setItem(KEY, JSON.stringify(s))
    else sessionStorage.removeItem(KEY)
    subs.forEach((f) => f())
  },
  subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f) } },
}

export async function admin<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api/admin${path}`, {
      method, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20_000),
      headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(now ? { Authorization: `Bearer ${now.token}` } : {}) },
    })
  } catch {
    throw new NetworkError('No connection to Site View.')
  }
  if (res.ok) return res.json()
  const err = await res.json().catch(() => ({}))
  if (res.status === 401 && now) adminSession.set(null)
  const first = err.errors ? (Object.values(err.errors)[0] as string[])[0] : null
  throw new ApiError(res.status, first ?? (res.status === 429 ? 'Too many tries. Wait a minute.' : res.status >= 500 ? 'Something went wrong on our side. Try again.' : err.message || 'That did not work.'), err.errors)
}
