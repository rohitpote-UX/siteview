import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { motion } from 'framer-motion'
import { CircleCheck, MessageCircle, Phone, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { admin, type DueRow, type Summary } from '../../lib/admin'
import { day, daysUntil, inr, longDay, short } from '../../lib/format'
import { Button, Card, Count, Head, Load, Sheet } from '../../ui/kit'
import { ago, useCatalogue } from './Companies'
import { callText, DiaryForm } from './Diary'
import { PaymentForm, priceText } from './Payments'

/** Our own business on one page: what came in, who pays, and whom to call today. */
export function MyBusiness() {
  const go = useNavigate()
  const q = useQuery({ queryKey: ['admin', 'business'], queryFn: () => admin<Summary>('GET', '/business') })
  const [call, setCall] = useState<number | null>(null)
  const [pay, setPay] = useState<{ id?: number } | null>(null)
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4"><h1 className="text-4xl font-semibold tracking-tight">My business</h1>
        <div className="flex flex-wrap gap-2"><Button tone="line" onClick={() => go('/admin/new')}>Add a company</Button><Button tone="brand" icon={Plus} onClick={() => setPay({})}>Record a payment</Button></div></div>
      <Load q={q}>{(s) => <Body s={s} onPay={(id) => setPay({ id })} onCall={setCall} />}</Load>
      <Sheet open={!!pay} onClose={() => setPay(null)} title="Record a payment">{pay && <PaymentForm id={pay.id} onDone={() => setPay(null)} />}</Sheet>
      <Sheet open={!!call} onClose={() => setCall(null)} title="Write down a call">{call && <DiaryForm id={call} onDone={() => setCall(null)} />}</Sheet>
    </div>
  )
}

/** Whole rupees: on this page paise are only noise. The Payments page has them. */
const rs = (paise: number) => inr(Math.round(paise / 100) * 100)
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`

function Body({ s, onPay, onCall }: { s: Summary; onPay: (id: number) => void; onCall: (id: number) => void }) {
  const cat = useCatalogue()
  const { clients: c, revenue: r } = s
  const diff = r.month - r.last_month_same_days
  const figures: [string, number, (n: number) => string, string][] = [
    ['This financial year', r.year, rs, `Since ${longDay(r.year_from)}${r.year_gst ? `, plus ${rs(r.year_gst)} GST` : ''}`],
    ['Clients', c.total - c.closed, String, [`${c.paying} paying`, c.read_only && `${c.read_only} read-only`, c.new_month && `${c.new_month} new this month`].filter(Boolean).join(', ')],
    ['Expected every month', s.monthly, rs, `From ${many(c.paying, 'paying client')}, without GST`],
  ]
  return <>
    <div className="grid gap-6 lg:grid-cols-[1.1fr_2fr]">
      <Card className="flex flex-col justify-between gap-6 bg-ink! p-7 text-white">
        <p className="text-lg">Revenue this month</p>
        <div><p className="text-5xl font-semibold tracking-tight max-sm:text-4xl"><Count value={r.month} format={rs} /></p>
          <p className="mt-2 text-white/75">{r.month === 0 && r.last_month === 0 ? 'Record a payment and it shows here.' : diff === 0 ? 'Same as by this day last month' : `${rs(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than by this day last month`}</p></div>
        <p className="text-[15px] text-white/75">Last month {rs(r.last_month)}. Since the start {rs(r.all)}.</p>
      </Card>
      <Card className="grid content-center gap-x-6 gap-y-6 p-7 sm:grid-cols-3">
        {figures.map(([k, v, format, note]) => <div key={k}><p className="text-[15px] text-mute">{k}</p><p className="text-3xl font-semibold tracking-tight"><Count value={v} format={format} /></p><p className="mt-1 text-[15px] text-mute">{note}</p></div>)}
      </Card>
    </div>
    <Todo s={s} onPay={onPay} onCall={onCall} />
    <div className="grid gap-6 lg:grid-cols-[2fr_1.1fr] lg:items-start">
      <Card className="p-6"><Head title="Revenue in the last 12 months" className="mb-4" /><Months months={s.months} /></Card>
      <div className="grid gap-6">
        <Card className="p-6"><Head title="Who paid most this year" className="mb-2" />
          {s.top.length ? <Bars rows={s.top.map((t) => ({ key: t.id, label: <Link to={`/admin/companies/${t.id}`} className="hover:text-ember">{t.name}</Link>, v: t.amount, text: short(t.amount) }))} /> : <p className="text-mute">No payments this financial year yet.</p>}</Card>
        {s.plans.length > 0 && <Card className="p-6"><Head title="Clients by plan" className="mb-2" /><Bars rows={s.plans.map((p) => ({ key: p.name, label: p.name, v: p.n, text: String(p.n) }))} /></Card>}
        <Card className="p-6"><Head title="Clients by kind of business" className="mb-2" />
          {s.kinds.length ? <Bars rows={s.kinds.map((k) => ({ key: k.kind ?? '-', label: (k.kind && cat.data?.kinds[k.kind]?.name) || 'Not set', v: k.n, text: String(k.n) }))} /> : <p className="text-mute">No clients yet.</p>}</Card>
      </div>
    </div>
    <p className="max-w-3xl text-sm text-mute">Revenue is the money you recorded under Payments, without GST. It is not profit: your own costs are not counted here.{c.test > 0 && ` ${many(c.test, 'test company is', 'test companies are')} left out.`}</p>
  </>
}

/** The reason to open this page every morning. Money first. */
function Todo({ s, onPay, onCall }: { s: Summary; onPay: (id: number) => void; onCall: (id: number) => void }) {
  const [more, setMore] = useState(false)
  const due = (d: DueRow) => { const n = daysUntil(d.ends_on!); return n < 0 ? `Plan ended ${ago(d.ends_on).toLowerCase()}` : n === 0 ? 'Plan ends today.' : `Plan ends in ${many(n, 'day')}, on ${longDay(d.ends_on!)}.` }
  const found: { d: DueRow; text: string; tone?: string; act: 'pay' | 'call' | 'open' }[] = [
    ...s.overdue.map((d) => ({ d, text: `${due(d)}. They are read-only now.`, tone: 'text-bad', act: 'pay' as const })),
    ...s.calls.map((d) => ({ d, text: `${callText(d.next_call_on!)}.`, tone: 'text-warn', act: 'call' as const })),
    ...s.renewals.map((d) => ({ d, text: due(d), tone: 'text-warn', act: 'pay' as const })),
    ...s.stuck.map((d) => ({ d, text: `Getting started, ${d.start!.done} of ${d.start!.total} done. Next: ${d.start!.next!.toLowerCase()}.`, act: 'call' as const })),
    ...s.quiet.map((d) => ({ d, text: d.last_seen ? `Nobody has used the app since ${longDay(d.last_seen)}. Call them before they leave.` : 'Nobody has used the app yet. Help them start.', act: 'call' as const })),
    ...s.no_price.map((d) => ({ d, text: 'No price set, so your expected income is too low.', act: 'open' as const })),
    ...s.no_end.map((d) => ({ d, text: 'No “Paid until” date, so nothing reminds you to renew.', act: 'open' as const })),
  ]
  // One line per client, whatever there is to say about them. The first reason decides the button.
  const items = [...new Map(found.map((x) => [x.d.id, x])).keys()].map((id) => { const all = found.filter((x) => x.d.id === id); return { ...all[0], more: all.slice(1).map((x) => x.text) } })
  const ask = [...s.overdue, ...s.renewals].reduce((n, d) => n + (d.price ?? 0), 0)
  return (
    <Card className="p-6">
      <Head title="To do" action={ask > 0 ? <span className="text-right text-[15px] text-mute">To collect <b className="font-semibold text-ink">{inr(ask)}</b> without GST</span> : undefined} />
      {items.length ? <>
        <ul className="divide-y divide-line">{(more ? items : items.slice(0, 6)).map(({ d, text, more: also, tone, act }) => (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
            <div className="min-w-0 flex-1 basis-64"><Link to={`/admin/companies/${d.id}`} className="font-semibold hover:text-ember">{d.name}</Link><p className={clsx('text-[15px]', tone ?? 'text-mute')}>{text}</p>{also.map((x) => <p key={x} className="text-[15px] text-mute">{x}</p>)}</div>
            {act === 'pay' && <span className="font-semibold tabular-nums">{priceText(d.price, d.price_every)}</span>}
            <span className="flex gap-2">{act === 'pay' && d.owner?.phone && <a href={remind(d)} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-2 rounded-full border border-line bg-white px-4 text-[15px] font-medium hover:bg-sunk"><MessageCircle className="size-5" aria-hidden />Remind</a>}
              {act === 'call' && d.owner?.phone && <a href={`tel:${d.owner.phone.replace(/\s/g, '')}`} className="inline-flex h-11 items-center gap-2 rounded-full border border-line bg-white px-4 text-[15px] font-medium hover:bg-sunk"><Phone className="size-5" aria-hidden />Call</a>}
              {act === 'call' ? <Button small tone="line" onClick={() => onCall(d.id)}>Write it down</Button> : act === 'pay' ? <Button small onClick={() => onPay(d.id)}>They paid</Button> : <Link to={`/admin/companies/${d.id}`} className="inline-flex h-11 items-center rounded-full border border-line bg-white px-4 text-[15px] font-medium hover:bg-sunk">Open</Link>}</span>
          </li>))}</ul>
        {items.length > 6 && <Button small tone="line" className="mt-2" onClick={() => setMore(!more)}>{more ? 'Show less' : `Show all ${items.length}`}</Button>}
      </> : <p className="flex items-center gap-2 py-2 text-good"><CircleCheck className="size-5" aria-hidden />Nothing to follow up. Every client is paid and active.</p>}
    </Card>
  )
}
/** Opens WhatsApp with a message ready. Nothing is sent until you press send there. */
function remind(d: DueRow) {
  const n = d.owner!.phone!.replace(/\D/g, '').replace(/^0+/, '')
  const over = daysUntil(d.ends_on!) < 0
  const text = `Namaste ${d.owner!.name}, your Site View plan for ${d.name} ${over ? 'ended' : 'ends'} on ${longDay(d.ends_on!)}. ${d.price ? `The renewal is ${priceText(d.price, d.price_every)}, without GST. ` : ''}Please renew ${over ? 'to continue adding new entries' : 'before then, so your work does not stop'}. All your data is safe.`
  return `https://wa.me/${n.length === 10 ? `91${n}` : n}?text=${encodeURIComponent(text)}`
}

const BAR = '#C23F00'
function Months({ months }: { months: Summary['months'] }) {
  const [at, setAt] = useState<number | null>(null)
  const max = Math.max(1, ...months.map((m) => m.revenue))
  const name = (m: string, long = false) => day(`${m}-01`, long ? { month: 'long', year: 'numeric' } : { month: 'short' })
  const said = (m: Summary['months'][number]) => `${inr(m.revenue)}, ${many(m.new, 'new client')}`
  return (
    <figure>
      <div className="relative" onMouseLeave={() => setAt(null)}>
        {at !== null && <div className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-xl bg-ink px-3 py-2 text-[13px] whitespace-nowrap text-white shadow-lift" style={{ left: `clamp(80px, ${((at + 0.5) / 12) * 100}%, calc(100% - 80px))` }}><b>{name(months[at].month, true)}</b><br />{said(months[at])}</div>}
        <div className="flex h-52 items-end border-b border-line">
          {months.map((m, i) => (
            <button key={m.month} type="button" aria-label={`${name(m.month, true)}: ${said(m)}`} onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} onClick={() => setAt(i)} className={clsx('flex h-full flex-1 items-end justify-center rounded-t-lg px-0.5', at === i && 'bg-sunk')}>
              <motion.span className="w-full max-w-8 rounded-t" style={{ background: BAR }} initial={{ height: 0 }} animate={{ height: `${(m.revenue / max) * 94}%` }} transition={{ duration: 0.6, delay: i * 0.03, ease: 'easeOut' }} />
            </button>))}
        </div>
        <div className="mt-2 flex text-center text-[13px] text-mute" aria-hidden>{months.map((m) => <span key={m.month} className="flex-1">{name(m.month)}<span className="block text-ink max-md:hidden">{m.revenue ? short(m.revenue) : '–'}</span></span>)}</div>
      </div>
      <details className="mt-4"><summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-medium">Show as a table</summary>
        <table className="w-full text-left text-[15px]"><thead className="text-sm text-mute"><tr><th scope="col" className="py-2 font-medium">Month</th><th scope="col" className="py-2 text-right font-medium">Revenue</th><th scope="col" className="py-2 text-right font-medium">New clients</th></tr></thead>
          <tbody className="divide-y divide-line">{[...months].reverse().map((m) => <tr key={m.month}><td className="py-2">{name(m.month, true)}</td><td className="py-2 text-right tabular-nums">{inr(m.revenue)}</td><td className="py-2 text-right tabular-nums">{m.new}</td></tr>)}</tbody></table>
      </details>
    </figure>
  )
}

function Bars({ rows }: { rows: { key: string | number; label: ReactNode; v: number; text: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.v))
  return <ul className="grid gap-3.5">{rows.map((r, i) => <li key={r.key}><div className="mb-1.5 flex justify-between gap-3 text-[15px]"><span className="min-w-0 truncate">{r.label}</span><b className="font-semibold tabular-nums">{r.text}</b></div>
    <div className="h-2.5 rounded bg-sunk"><motion.div className="h-full rounded" style={{ background: BAR }} initial={{ width: 0 }} animate={{ width: `${(r.v / max) * 100}%` }} transition={{ duration: 0.6, delay: i * 0.05, ease: 'easeOut' }} /></div></li>)}</ul>
}
