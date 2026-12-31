import type { Every, Paid } from './admin'

export const MONTHS: Record<Every, number> = { month: 1, quarter: 3, half: 6, year: 12 }

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/**
 * The last day a new payment covers. A plan still running is added to, so paying early loses nothing. A plan that has
 * ended starts again today. A plan that ends on the last day of a month keeps doing so.
 */
export function coversUntil(endsOn: string | null, every: Every, today: string): string {
  const [y, m, d] = (endsOn && endsOn >= today ? endsOn : today).split('-').map(Number)
  const from = new Date(y, m - 1, endsOn && endsOn >= today ? d : d - 1)
  const month = from.getMonth() + MONTHS[every]
  const last = (mm: number) => new Date(from.getFullYear(), mm + 1, 0).getDate()
  const atEnd = from.getDate() === last(from.getMonth())
  return iso(new Date(from.getFullYear(), month, atEnd ? last(month) : Math.min(from.getDate(), last(month))))
}

/** The GST inside an amount that already includes it. */
export const gstInside = (paise: number, rate: number) => Math.round((paise * rate) / (100 + rate))

/** Opens in Excel. A cell that starts like a formula is made plain text, because people type these notes. */
export function paymentsCsv(list: Paid[]): string {
  const cell = (v: string | number | null) => { let s = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  const rupees = (p: number) => (p / 100).toFixed(2)
  const rows = list.map((p) => [p.paid_on, p.company, p.gstin, p.purpose, rupees(p.amount), rupees(p.gst), rupees(p.amount - p.gst), p.method, p.reference, p.covers_until, p.note, p.void_at ? 'Cancelled' : p.is_test ? 'Test company' : 'Counted', p.void_reason])
  return '\ufeff' + [['Date', 'Company', 'GSTIN', 'For', 'Received', 'GST', 'Revenue', 'Paid by', 'Reference', 'Plan until', 'Note', 'State', 'Why cancelled'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n')
}
