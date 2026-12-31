import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { Download, IndianRupee, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { admin, type CompanyMoney, type CompanyRow, type Every, type Paid } from '../../lib/admin'
import { inr, longDay, toPaise, today } from '../../lib/format'
import { coversUntil, gstInside, paymentsCsv } from '../../lib/plan'
import { Button, Card, Choice, Empty, Field, Head, Load, Sheet, useToast } from '../../ui/kit'
import { Switch } from './parts'

export const EVERY: Record<Every, string> = { month: 'a month', quarter: 'every 3 months', half: 'every 6 months', year: 'a year' }
const METHOD: Record<string, string> = { upi: 'UPI', bank: 'Bank transfer', cash: 'Cash', cheque: 'Cheque', card: 'Card' }
const PURPOSE: Record<Paid['purpose'], string> = { plan: 'Plan', setup: 'Set-up or training', other: 'Other work' }
export const priceText = (price: number | null, every: Every) => (price === null ? 'No price set' : price === 0 ? 'Free' : `${inr(price)} ${EVERY[every]}`)

const useMoney = (id: number | null) => useQuery({ queryKey: ['admin', 'money', id], queryFn: () => admin<CompanyMoney>('GET', `/companies/${id}/money`), enabled: id !== null })
/** The answer is the company's new state, so it shows at once. main.tsx refreshes everything else on screen. */
function useChange(id: number, fn: () => Promise<CompanyMoney>, done: string, after?: () => void) {
  const toast = useToast()
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: (r) => { qc.setQueryData(['admin', 'money', id], r); toast(done); after?.() }, onError: (e) => toast(e.message, 'bad') })
}

/** Every payment from every client, for checking and for the accountant. */
export function Payments() {
  const q = useQuery({ queryKey: ['admin', 'payments'], queryFn: () => admin<Paid[]>('GET', '/payments') })
  const [adding, setAdding] = useState(false)
  const [year, setYear] = useState('')
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4"><h1 className="text-4xl font-semibold tracking-tight">Payments</h1><Button tone="brand" icon={Plus} onClick={() => setAdding(true)}>Record a payment</Button></div>
      <Load q={q}>{(all) => {
        const years = [...new Set(all.map((p) => fy(p.paid_on)))]
        const list = all.filter((p) => !year || fy(p.paid_on) === year)
        const live = list.filter((p) => !p.void_at && !p.is_test)
        const sum = (f: (p: Paid) => number) => live.reduce((s, p) => s + f(p), 0)
        if (!all.length) return <Card><Empty icon={IndianRupee} title="No payments yet">When a client pays you, record it here. Your revenue is worked out from these entries.</Empty></Card>
        return <>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <label><span className="mb-2 block text-[15px] font-medium">Financial year</span><select className="field w-auto bg-white pr-10" value={year} onChange={(e) => setYear(e.target.value)}><option value="">All years</option>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
            <Button tone="line" icon={Download} onClick={() => save(paymentsCsv(list), `site-view-payments-${year || 'all'}.csv`)}>Download for Excel</Button>
          </div>
          <Card className="grid gap-5 p-6 sm:grid-cols-3">{([['Received', sum((p) => p.amount)], ['GST in it', sum((p) => p.gst)], ['Revenue', sum((p) => p.amount - p.gst)]] as const).map(([k, v]) => <div key={k}><p className="text-[15px] text-mute">{k}</p><p className="text-2xl font-semibold tracking-tight tabular-nums">{inr(v)}</p></div>)}</Card>
          <Card className="px-6 py-3"><PaidList list={list} company /></Card>
        </>
      }}</Load>
      <Sheet open={adding} onClose={() => setAdding(false)} title="Record a payment"><PaymentForm onDone={() => setAdding(false)} /></Sheet>
    </div>
  )
}
const fy = (d: string) => { const [y, m] = d.split('-').map(Number); const a = m >= 4 ? y : y - 1; return `${a}-${String(a + 1).slice(2)}` }
function save(text: string, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

function PaidList({ list, company }: { list: Paid[]; company?: boolean }) {
  const [cancel, setCancel] = useState<Paid | null>(null)
  return <>
    <ul className="divide-y divide-line">{list.map((p) => (
      <li key={p.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-4">
        <div className="min-w-0 flex-1 basis-60">
          <p className={clsx('font-semibold', p.void_at && 'text-mute')}>{company ? <Link to={`/admin/companies/${p.business_id}`} className="hover:text-ember">{p.company ?? 'Company'}</Link> : PURPOSE[p.purpose]}</p>
          <p className="text-[15px] text-mute">{[longDay(p.paid_on), METHOD[p.method], company && PURPOSE[p.purpose], p.reference, p.covers_until && `plan until ${longDay(p.covers_until)}`].filter(Boolean).join(', ')}</p>
          {p.note && <p className="text-[15px]">{p.note}</p>}
          {p.void_at && <p className="text-[15px] text-bad">Cancelled: {p.void_reason}</p>}
          {p.is_test && !p.void_at && <p className="text-[15px] text-mute">Test company, not counted</p>}
        </div>
        <div className="text-right"><p className={clsx('text-lg font-semibold tabular-nums', p.void_at && 'text-mute line-through')}>{inr(p.amount)}</p>{p.gst > 0 && <p className="text-sm text-mute">with {inr(p.gst)} GST</p>}</div>
        {!p.void_at && <Button small tone="line" aria-label={`Cancel the payment of ${inr(p.amount)}`} onClick={() => setCancel(p)}>Cancel</Button>}
      </li>))}</ul>
    <Sheet open={!!cancel} onClose={() => setCancel(null)} title="Cancel this payment">{cancel && <CancelForm p={cancel} onDone={() => setCancel(null)} />}</Sheet>
  </>
}
function CancelForm({ p, onDone }: { p: Paid; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const m = useChange(p.business_id, () => admin<CompanyMoney>('POST', `/payments/${p.id}/cancel`, { reason }), 'Payment cancelled', onDone)
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
      <p>{inr(p.amount)} from {p.company} on {longDay(p.paid_on)} will no longer count as revenue. It stays in the list, marked as cancelled.</p>
      {p.covers_until && <p className="rounded-2xl bg-warnbg px-4 py-3 text-warn">The “Paid until” date does not change by itself. Correct it on the company’s page if you need to.</p>}
      <Field label="Why?"><input className="field" required minLength={5} maxLength={200} placeholder="Cheque bounced, typed twice" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <Button type="submit" tone="bad" busy={m.isPending} disabled={reason.trim().length < 5}>Cancel this payment</Button>
    </form>
  )
}

/** With an id: a payment from that company. Without: choose the company first. */
export function PaymentForm({ id, onDone }: { id?: number; onDone: () => void }) {
  const [who, setWho] = useState<number | null>(id ?? null)
  const list = useQuery({ queryKey: ['admin', 'companies'], queryFn: () => admin<CompanyRow[]>('GET', '/companies'), enabled: id === undefined })
  const money = useMoney(who)
  return (
    <div className="grid gap-5">
      {id === undefined && <Load q={list} rows={1}>{(all) => <Field label="Who paid?"><select className="field" value={who ?? ''} onChange={(e) => setWho(e.target.value ? +e.target.value : null)}><option value="">Choose a company</option>{all.filter((c) => !c.is_test).sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}</Load>}
      {who !== null && <Load q={money} rows={2}>{(m) => <PaymentFields key={who} id={who} m={m} onDone={onDone} />}</Load>}
    </div>
  )
}
function PaymentFields({ id, m, onDone }: { id: number; m: CompanyMoney; onDone: () => void }) {
  const [ref] = useState(() => crypto.randomUUID())
  const [f, set] = useState({ purpose: 'plan' as Paid['purpose'], amount: m.price ? String(m.price / 100) : '', gst: 'none' as 'none' | '18' | 'own', own: '', paid_on: today(), covers_until: coversUntil(m.ends_on, m.price_every, today()), method: 'upi', reference: '', note: '' })
  const amount = toPaise(f.amount || 0)
  const gst = f.gst === '18' ? gstInside(amount, 18) : f.gst === 'own' ? toPaise(f.own || 0) : 0
  /** The agreed price is without GST. If that is still what the box says, the GST comes on top of it, not out of it. */
  const withGst = (g: typeof f.gst) => {
    const plain = m.price ?? 0, full = Math.round(plain * 1.18)
    const next = plain && g === '18' && amount === plain ? full : plain && g !== '18' && f.gst === '18' && amount === full ? plain : amount
    set({ ...f, gst: g, amount: next === amount ? f.amount : String(next / 100) })
  }
  const go = useChange(id, () => admin<CompanyMoney>('POST', `/companies/${id}/payments`, { ref, purpose: f.purpose, amount, gst, paid_on: f.paid_on, covers_until: f.purpose === 'plan' ? f.covers_until || null : null, method: f.method, reference: f.reference || null, note: f.note || null }), 'Payment recorded', onDone)
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); go.mutate() }}>
      <p className="rounded-2xl bg-white px-4 py-3 text-[15px]"><b className="font-semibold">{priceText(m.price, m.price_every)}</b>{!!m.price && ', without GST'}<span className="block text-mute">{m.ends_on ? `Paid until ${longDay(m.ends_on)}` : 'No “Paid until” date yet'}</span></p>
      <Choice label="What for?" value={f.purpose} onChange={(purpose) => set({ ...f, purpose })} items={(['plan', 'setup', 'other'] as const).map((k) => ({ id: k, label: PURPOSE[k] }))} />
      <Field label="Amount received (₹)" hint="Everything that reached you, GST included."><input className="field text-xl font-semibold" type="number" inputMode="decimal" min="0.01" step="0.01" required value={f.amount} onChange={(e) => set({ ...f, amount: e.target.value })} /></Field>
      <Choice label="GST in this amount" value={f.gst} onChange={withGst} items={[{ id: 'none', label: 'No GST' }, { id: '18', label: '18% included' }, { id: 'own', label: 'Another amount' }]} />
      {f.gst === 'own' && <Field label="GST (₹)"><input className="field" type="number" inputMode="decimal" min="0" step="0.01" required value={f.own} onChange={(e) => set({ ...f, own: e.target.value })} /></Field>}
      {gst > 0 && amount > gst && <p className="-mt-2 text-[15px]">Revenue <b className="font-semibold">{inr(amount - gst)}</b>, GST {inr(gst)}</p>}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Received on"><input className="field" type="date" max={today()} required value={f.paid_on} onChange={(e) => set({ ...f, paid_on: e.target.value })} /></Field>
        {f.purpose === 'plan' && <Field label="Plan paid until"><input className="field" type="date" value={f.covers_until} onChange={(e) => set({ ...f, covers_until: e.target.value })} /></Field>}
      </div>
      {f.purpose === 'plan' && <p className="-mt-2 text-sm text-mute">The company stays active until this day. An earlier date never shortens their plan.</p>}
      <Choice label="Paid by" value={f.method} onChange={(method) => set({ ...f, method })} items={Object.entries(METHOD).map(([k, label]) => ({ id: k, label }))} />
      <Field label="Reference" hint="UPI or bank number, cheque number, your invoice number."><input className="field" maxLength={80} value={f.reference} onChange={(e) => set({ ...f, reference: e.target.value })} /></Field>
      <Field label="Note"><input className="field" maxLength={300} value={f.note} onChange={(e) => set({ ...f, note: e.target.value })} /></Field>
      <Button type="submit" tone="brand" busy={go.isPending} disabled={amount <= 0 || gst >= amount}>Record {amount > 0 ? inr(amount) : 'payment'}</Button>
    </form>
  )
}

/** On a company's page: the price, and what they have paid us. */
export function MoneyCard({ id }: { id: number }) {
  const q = useMoney(id)
  const [sheet, setSheet] = useState<'price' | 'pay' | null>(null)
  return (
    <Load q={q} rows={1}>{(m) => {
      const live = m.payments.filter((p) => !p.void_at)
      return (
        <Card className="p-6">
          <Head title="What they pay us" action={<Button small tone="line" onClick={() => setSheet('price')}>{m.price === null ? 'Set the price' : 'Change price'}</Button>} />
          {m.is_test ? <p className="mt-1 text-mute">This is a test company. It is left out of your clients and revenue.</p> : <>
            <div className="mt-3 flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
              {([['Price', priceText(m.price, m.price_every)], ['Paid until', m.ends_on ? longDay(m.ends_on) : 'No end date'], ['Revenue so far', inr(live.reduce((s, p) => s + p.amount - p.gst, 0))]] as const).map(([k, v]) => <div key={k}><p className="text-[15px] text-mute">{k}</p><p className="text-2xl font-semibold tracking-tight tabular-nums">{v}</p></div>)}
              <Button tone="brand" icon={Plus} onClick={() => setSheet('pay')}>Record a payment</Button>
            </div>
            {m.payments.length > 0 && <div className="mt-4 border-t border-line"><PaidList list={m.payments} /></div>}
          </>}
          <Sheet open={sheet === 'price'} onClose={() => setSheet(null)} title="Price for this company"><PriceForm id={id} m={m} onDone={() => setSheet(null)} /></Sheet>
          <Sheet open={sheet === 'pay'} onClose={() => setSheet(null)} title="Record a payment"><PaymentForm id={id} onDone={() => setSheet(null)} /></Sheet>
        </Card>
      )
    }}</Load>
  )
}
function PriceForm({ id, m, onDone }: { id: number; m: CompanyMoney; onDone: () => void }) {
  const [f, set] = useState({ price: m.price === null ? '' : String(m.price / 100), every: m.price_every, test: m.is_test })
  const go = useChange(id, () => admin<CompanyMoney>('PUT', `/companies/${id}/price`, { price: f.price === '' ? null : toPaise(f.price), price_every: f.every, is_test: f.test }), 'Saved', onDone)
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); go.mutate() }}>
      <Field label="Price without GST (₹)" hint="Type 0 if they use it free. Leave empty if you have not decided."><input className="field text-xl font-semibold" type="number" inputMode="decimal" min="0" step="0.01" value={f.price} onChange={(e) => set({ ...f, price: e.target.value })} /></Field>
      <Choice label="How often?" value={f.every} onChange={(every) => set({ ...f, every })} items={[{ id: 'month', label: 'Every month' }, { id: 'quarter', label: 'Every 3 months' }, { id: 'half', label: 'Every 6 months' }, { id: 'year', label: 'Every year' }]} />
      <div className="flex items-center justify-between gap-4 rounded-2xl bg-white p-4"><span><b className="block font-medium">Test company</b><span className="text-[15px] text-mute">For demos and trying things out. Left out of your clients and revenue.</span></span><Switch on={f.test} label="Test company" onChange={() => set({ ...f, test: !f.test })} /></div>
      <p className="text-sm text-mute">Only full admins see the price. The client and your setup staff do not.</p>
      <Button type="submit" tone="brand" busy={go.isPending}>Save</Button>
    </form>
  )
}
