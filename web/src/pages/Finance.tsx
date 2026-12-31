import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowLeft, ChevronRight, Plus, Search, Users } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { FormBody } from '../forms/forms'
import { get, send } from '../lib/api'
import { useAuth } from '../lib/auth'
import { inr, short, toPaise } from '../lib/format'
import { t, useT } from '../lib/i18n'
import type { Bill, Category, Money, MonthFlow, Party } from '../lib/types'
import { BillList } from '../ui/Bills'
import { CashFlow, Categories } from '../ui/Charts'
import { Button, Card, Choice, Count, Empty, Field, Head, IconButton, Load, Sheet, Tabs, useToast } from '../ui/kit'
import { Stat } from '../ui/parts'

interface Overview { totals: Money; projects: { id: number; name: string; progress: number; money: Money }[]; categories: Category[]; months: MonthFlow[] }

export default function Finance() {
  const t = useT()
  const [tab, setTab] = useState<'all' | 'people'>('all')
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2"><h1 className="text-4xl font-semibold tracking-tight">{t('Finance')}</h1><Tabs value={tab} onChange={setTab} items={[{ id: 'all', label: t('All projects') }, { id: 'people', label: t('Suppliers and clients') }]} /></div>
      {tab === 'all' ? <Totals /> : <Parties />}
    </div>
  )
}

function Totals() {
  const q = useQuery({ queryKey: ['finance'], queryFn: () => get<Overview>('/finance') })
  return (
    <Load q={q}>
      {({ totals: m, projects, categories, months }) => (
        <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
          <Card className="grid gap-6 p-6 lg:col-span-2 lg:grid-cols-[1fr_2fr] lg:p-8">
            <div>{m.receivable !== undefined ? <><p className="text-[17px] text-mute">{t('Clients owe you')}</p><p className="text-6xl font-semibold tracking-tight"><Count value={m.receivable} format={short} /></p><p className="mt-2 text-[15px] text-mute">{t('{0} received of {1} billed', inr(m.received!), inr(m.billed!))}</p></> : <><p className="text-[17px] text-mute">{t('Spent so far')}</p><p className="text-6xl font-semibold tracking-tight"><Count value={m.recorded} format={short} /></p></>}</div>
            <div className="grid grid-cols-2 content-center gap-6 sm:grid-cols-4"><Stat label={t('You have to pay')} note={t('Bills and wages')}>{short(m.payable)}</Stat><Stat label={t('Spent')} note={t('Budget {0}', short(m.budget))}>{short(m.recorded)}</Stat><Stat label={t('On order')} note={t('Bill not approved yet')}>{short(m.committed)}</Stat><Stat label={t('To approve')} note={t('Not a cost yet')}>{short(m.pending)}</Stat></div>
          </Card>
          <Card className="p-6"><Head title={t('Money in and out')} className="mb-3" /><CashFlow months={months} /></Card>
          <Card className="p-6"><Head title={t('Where the money went')} className="mb-3" />{categories.length ? <Categories rows={categories} /> : <p className="text-mute">{t('No costs recorded yet.')}</p>}</Card>
          <Card className="overflow-hidden lg:col-span-2">
            <Head title={t('Project by project')} className="p-6 pb-2" />
            <div className="hidden px-6 pb-4 md:block"><table className="w-full"><thead><tr className="border-b border-line text-right text-[15px] text-mute"><th className="py-3 text-left font-normal">{t('Project')}</th><th className="font-normal">{t('Budget')}</th><th className="font-normal">{t('Spent')}</th><th className="font-normal">{t('Left after orders')}</th><th className="font-normal">{t('To pay')}</th>{m.receivable !== undefined && <th className="font-normal">{t('Client owes')}</th>}</tr></thead>
              <tbody>{projects.map((p) => <tr key={p.id} className="border-b border-line/70 text-right tabular-nums last:border-0"><td className="py-3.5 text-left"><Link to={`/projects/${p.id}/money`} className="font-medium underline decoration-line underline-offset-4 hover:decoration-brand">{p.name}</Link></td><td>{short(p.money.budget)}</td><td>{short(p.money.recorded)}</td><td className={clsx(p.money.remaining < 0 && 'font-medium text-bad')}>{short(p.money.remaining)}</td><td>{short(p.money.payable)}</td>{p.money.receivable !== undefined && <td>{short(p.money.receivable)}</td>}</tr>)}</tbody></table></div>
            <ul className="divide-y divide-line md:hidden">{projects.map((p) => <li key={p.id}><Link to={`/projects/${p.id}/money`} className="flex items-center gap-3 px-6 py-4"><span className="flex-1"><b className="block font-medium">{p.name}</b><span className="text-[15px] text-mute">{t('{0} of {1}', short(p.money.recorded), short(p.money.budget))}</span></span><span className={clsx('text-right text-[15px] font-medium', p.money.remaining < 0 ? 'text-bad' : 'text-good')}>{short(Math.abs(p.money.remaining))} {p.money.remaining < 0 ? t('over') : t('left')}</span><ChevronRight className="size-5 text-mute" /></Link></li>)}</ul>
          </Card>
        </div>
      )}
    </Load>
  )
}

function Parties() {
  const { can } = useAuth()
  const [find, setFind] = useState('')
  const [adding, setAdding] = useState(false)
  const q = useQuery({ queryKey: ['parties'], queryFn: () => get<Party[]>('/parties') })
  return (
    <div className="grid gap-4">
      <div className="flex gap-2"><span className="relative flex-1"><Search className="absolute top-1/2 left-4 size-5 -translate-y-1/2 text-mute" aria-hidden /><input type="search" className="field bg-white pl-12" aria-label={t('Find a supplier or client')} placeholder={t('Find a supplier or client')} value={find} onChange={(e) => setFind(e.target.value)} /></span>{can('finance.record') && <Button icon={Plus} onClick={() => setAdding(true)}>{t('Add')}</Button>}</div>
      <Load q={q}>{(all) => { const list = all.filter((p) => p.name.toLowerCase().includes(find.toLowerCase())); return list.length ? <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{list.map((p) => { const b = p.balance ?? 0; return <li key={p.id}><Link to={`/finance/party/${p.id}`} className="flex items-center justify-between gap-3 rounded-card bg-white p-5 shadow-card transition hover:shadow-lift"><span className="min-w-0"><b className="block truncate font-semibold">{p.name}</b><span className="text-[15px] text-mute capitalize">{t(p.type[0].toUpperCase() + p.type.slice(1))}</span></span><span className="shrink-0 text-right"><b className="block text-lg font-semibold tabular-nums">{short(Math.abs(b))}</b><span className="text-sm text-mute">{b > 0 ? t('you owe') : b < 0 ? t('they owe') : t('settled')}</span></span></Link></li> })}</ul> : <Card><Empty icon={Users} title={t('Nobody here yet')}>{t('Add your suppliers, contractors and clients once. Use them on every project.')}</Empty></Card> }}</Load>
      <Sheet open={adding} onClose={() => setAdding(false)} title={t('Add supplier or client')}><PartyForm onDone={() => setAdding(false)} /></Sheet>
    </div>
  )
}

function PartyForm({ onDone }: { onDone: () => void }) {
  const toast = useToast()
  const [f, set] = useState({ name: '', type: 'supplier', phone: '', gstin: '', opening: '', side: 'owe' })
  const m = useMutation({ mutationFn: () => send('POST', '/parties', { name: f.name, type: f.type, phone: f.phone || null, gstin: f.gstin.toUpperCase() || null, opening_balance: toPaise(f.opening || 0) * (f.side === 'owe' ? 1 : -1) }), onSuccess: () => { toast(t('{0} added', f.name)); onDone() }, onError: (e) => toast(e.message, 'bad') })
  return (
    <FormBody onSubmit={() => m.mutate()} busy={m.isPending} label={t('Save')} disabled={!f.name.trim()}>
      <Field label={t('Name')}><input className="field" required value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} /></Field>
      <Choice label={t('Who are they?')} value={f.type} onChange={(v) => set({ ...f, type: v, side: v === 'client' ? 'due' : 'owe' })} items={[{ id: 'supplier', label: t('Supplier') }, { id: 'contractor', label: t('Contractor') }, { id: 'client', label: t('Client') }, { id: 'other', label: t('Other') }]} />
      <Field label={t('Phone')}><input className="field" type="tel" value={f.phone} onChange={(e) => set({ ...f, phone: e.target.value })} /></Field>
      <Field label={t('GST number')}><input className="field uppercase" maxLength={15} value={f.gstin} onChange={(e) => set({ ...f, gstin: e.target.value })} /></Field>
      <Field label={t('Old balance before Site View (₹)')} hint={t('So your first day starts with the right number.')}><input className="field" type="number" min="0" inputMode="decimal" step="0.01" value={f.opening} onChange={(e) => set({ ...f, opening: e.target.value })} /></Field>
      {+f.opening > 0 && <Choice label={t('Who owes whom?')} value={f.side} onChange={(v) => set({ ...f, side: v })} items={[{ id: 'owe', label: t('We owe them') }, { id: 'due', label: t('They owe us') }]} />}
    </FormBody>
  )
}

export function PartyPage() {
  const { id = '' } = useParams()
  const go = useNavigate()
  const q = useQuery({ queryKey: ['party', id], queryFn: () => get<Party & { transactions: Bill[] }>(`/parties/${id}`) })
  return (
    <Load q={q}>{(p) => { const b = p.balance ?? 0; return (
      <div className="grid gap-5 lg:grid-cols-[1fr_1.6fr] lg:items-start">
        <div className="grid gap-5">
          <div className="flex items-center gap-3 pt-1"><IconButton icon={ArrowLeft} label={t('Back')} onClick={() => go(-1)} /><div><h1 className="text-2xl font-semibold tracking-tight">{p.name}</h1><p className="text-[15px] text-mute"><span className="capitalize">{t(p.type[0].toUpperCase() + p.type.slice(1))}</span>{p.phone && `, ${p.phone}`}{p.gstin && `, ${p.gstin}`}</p></div></div>
          <Card className="grid gap-5 p-6"><div><p className="text-mute">{b > 0 ? t('You owe them') : b < 0 ? t('They owe you') : t('All settled')}</p><p className="text-5xl font-semibold tracking-tight tabular-nums">{inr(Math.abs(b))}</p></div><div className="grid grid-cols-3 gap-3"><Stat label={t('Old balance')}>{short(p.opening_balance ?? 0)}</Stat><Stat label={t('Billed')}>{short(p.billed ?? 0)}</Stat><Stat label={t('Paid')}>{short(p.settled ?? 0)}</Stat></div></Card>
        </div>
        {p.transactions.length ? <BillList bills={p.transactions} project /> : <Card><Empty icon={Users} title={t('No bills yet')}>{t('Bills with {0} on any project will show here.', p.name)}</Empty></Card>}
      </div>) }}</Load>
  )
}
