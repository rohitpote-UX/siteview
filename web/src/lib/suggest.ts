import { useQuery } from '@tanstack/react-query'
import { get } from './api'
import { day, qty, today } from './format'
import { t } from './i18n'

/** A sentence from the server with its values apart, so it reads properly in every language. */
export interface Hint { t: string; v: (string | number)[] }
export const hint = (h: Hint) => t(h.t, ...h.v.map((x) => typeof x === 'number' ? qty(x) : /^\d{4}-\d\d-\d\d$/.test(x) ? day(x) : t(x)))

export interface RegularBill { party_id: number | null; party: string | null; category: string; description: string | null; amount: number; last: string; times: number; due: boolean }
export interface TaskIdea { title: string; days: number; stage_id: number; stage: string; assignee_id: number | null }
export interface Suggestions {
  day: string
  report?: { done: Hint[]; planned: Hint[]; planned_on: string | null; ongoing: Hint[]; blockers: Hint[]; next: Hint[] }
  attendance?: { date: string; workers: number[]; headcounts: { skill: string; count: number }[]; marked_today: boolean }
  materials?: { now: { material_id: number; name: string; unit: string; quantity: number; why: Hint }[]; usual: Record<number, number> }
  bills?: { regular: RegularBill[]; party_category: Record<number, string>; recent: { party_id: number | null; amount: number; date: string; voucher_no: string }[] }
  tasks?: { ideas: TaskIdea[]; used: string[] }
  update?: string[]
}

/** What a form can be opened with. The person still checks it and sends it. */
export interface Start {
  fill?: boolean
  text?: string
  heads?: Record<string, number>
  material_id?: number
  quantity?: number
  amount?: number // paise
  party_id?: number | null
  category?: string
  description?: string | null
  cash?: boolean // from the site cash this person holds
  paid?: 'cash' | 'upi' | 'bank' | 'cheque'
}
export interface Ready { do: 'attendance' | 'report' | 'material' | 'bill' | 'update'; project_id: number; project: string; title: Hint; detail: Hint; start: Start }

export function useSuggest(projectId: number) {
  const q = useQuery({ queryKey: ['project', projectId, 'suggest'], queryFn: () => get<Suggestions>(`/projects/${projectId}/suggest`) })
  const s = q.data
  // Offline, this may be yesterday's copy. What was "finished today" then is not today's news.
  return s?.report && s.day !== today() ? { ...s, report: { ...s.report, done: [], planned: [], blockers: [] } } : s
}

export const useReady = () => {
  const q = useQuery({ queryKey: ['assistant'], queryFn: () => get<{ day: string; items: Ready[] }>('/assistant') })
  return q.data?.day === today() ? q.data.items : []
}
