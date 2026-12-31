import type { Lang } from './types'

let locale = 'en-IN'
export const setLocale = (l: Lang) => { locale = l === 'en' ? 'en-IN' : `${l}-IN-u-nu-latn` }

/** Paise to rupees, Indian grouping. Paise are shown only when there are some. */
export function inr(paise: number): string {
  const r = paise / 100
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(r)
}

/** ₹84.5 L, ₹3.4 Cr: how contractors say it. */
export function short(paise: number): string {
  const r = Math.abs(paise) / 100
  const sign = paise < 0 ? '-' : ''
  const f = (n: number) => String(+n.toFixed(n < 10 ? 2 : 1))
  // 99,99,999 rounds up to a crore, so choose the unit after rounding.
  if (r >= 99_95_000) return `${sign}₹${f(r / 1e7)} Cr`
  if (r >= 99_950) return `${sign}₹${f(r / 1e5)} L`
  if (r >= 1000) return `${sign}₹${f(r / 1e3)}K`
  return `${sign}₹${Math.round(r)}`
}

export const toPaise = (rupees: string | number) => Math.round(Number(rupees) * 100)

/** Today in the phone's own time zone, as YYYY-MM-DD. toISOString() would give yesterday before 5:30 am. */
export function today(offset = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const parse = (s: string) => new Date(s.length === 10 ? `${s}T00:00:00` : s)
export const day = (s: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => parse(s).toLocaleDateString(locale, opts)
export const longDay = (s: string) => day(s, { day: 'numeric', month: 'short', year: 'numeric' })
export const time = (s: string) => new Date(s).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })
export const daysUntil = (s: string) => Math.round((parse(s).getTime() - parse(today()).getTime()) / 86_400_000)
export const qty = (n: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n)
export const initials = (n: string) => n.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
export const firstName = (n: string) => n.split(/\s+/)[0]
