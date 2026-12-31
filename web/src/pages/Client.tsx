import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { FileText, Hammer, House, IndianRupee, ListChecks, MessageCircle, Phone, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { FormBody } from '../forms/forms'
import { get, send } from '../lib/api'
import { useAuth } from '../lib/auth'
import { day, firstName, inr, longDay } from '../lib/format'
import { useT } from '../lib/i18n'
import type { Decision, Message, Photo, PortalQuote, Stage, Update } from '../lib/types'
import { Building } from '../ui/Building'
import { Chat } from '../ui/Chat'
import { Avatar, Button, Card, Count, Empty, Field, Head, Load, Meter, Sheet, Status, useToast } from '../ui/kit'
import { PhotoStrip } from '../ui/parts'
import { PushNudge } from '../ui/Push'
import { PlanEnding } from '../ui/PlanEnding'
import { Logo } from '../ui/Shell'
import { Items, Totals } from './project/Contracts'
import { SyncChip } from '../ui/Sync'
import { Account } from './Settings'

interface Home {
  id: number; name: string; location: string | null; floors: number; published_progress: number; published_at: string | null; start_date: string; due_date: string; contractor: string; manager: { name: string; phone: string | null } | null; stage: string | null
  stages: Omit<Stage, 'id'>[]; updates: Update[]; photos: Photo[]; documents: { id: number; title: string; category: string; revision: number; url: string; created_at: string }[]; decisions: Decision[]; messages: Message[]; quotes?: PortalQuote[]
  payments: { billed: number; paid: number; bills: { id: number; voucher_no: string; description: string | null; amount: number; paid: number; due: number; date: string; due_date: string | null; status: string; receipts: { voucher_no: string; amount: number; method: string; date: string }[] }[] }
}
const NAV = [['/home', 'Home', House], ['/progress', 'Progress', ListChecks], ['/payments', 'Payments', IndianRupee], ['/documents', 'Documents', FileText], ['/messages', 'Messages', MessageCircle]] as const

/** What a homeowner sees. No construction terms, no internal figures, nothing that was not published. */
export default function ClientApp() {
  const { user } = useAuth()
  const t = useT()
  const list = useQuery({ queryKey: ['portal'], queryFn: () => get<{ id: number; name: string }[]>('/portal/projects') })
  const [picked, setPicked] = useState<number | null>(null)
  const id = picked ?? list.data?.[0]?.id
  const q = useQuery({ queryKey: ['portal', id], queryFn: () => get<Home>(`/portal/projects/${id}`), enabled: !!id })
  const link = (cls: (on: boolean) => string) => NAV.map(([to, label, Icon]) => <NavLink key={to} to={to} className={({ isActive }) => cls(isActive)}><Icon className="size-5.5" aria-hidden />{t(label)}</NavLink>)
  return (
    <div className="min-h-dvh warmth">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] md:px-8 md:pt-6">
        <Logo /><nav aria-label={t('Main')} className="hidden gap-1 rounded-full bg-white p-1 shadow-card md:flex">{link((on) => clsx('flex h-11 items-center gap-2 rounded-full px-4 text-[15px] font-medium', on ? 'bg-ink text-white' : 'text-mute hover:text-ink'))}</nav>
        <div className="flex gap-2"><SyncChip /><NavLink to="/account" aria-label={t('Your account')} className="rounded-full"><Avatar name={user!.name} /></NavLink></div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pt-5 pb-32 md:px-8 md:pb-14">
        <PlanEnding />
        {(list.data?.length ?? 0) > 1 && <select aria-label={t('Project')} className="field mb-5 max-w-sm bg-white" value={id} onChange={(e) => setPicked(+e.target.value)}>{list.data!.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
        <Routes>
          <Route path="/account" element={<div className="mx-auto grid max-w-lg gap-5"><h1 className="text-4xl font-semibold tracking-tight">{t('Settings')}</h1><Account /></div>} />
          <Route path="/*" element={list.data?.length === 0 ? <Card><Empty icon={House} title={t('Your project is not ready yet')}>{t('Your contractor will share it with you here.')}</Empty></Card> : <Load q={list.error ? list as any : q}>{(p: Home) => (
            <Routes><Route path="/home" element={<HomePage p={p} />} /><Route path="/progress" element={<ProgressPage p={p} />} /><Route path="/payments" element={<PaymentsPage p={p} />} /><Route path="/documents" element={<DocumentsPage p={p} />} /><Route path="/messages" element={<div className="mx-auto max-w-2xl"><h1 className="mb-5 text-4xl font-semibold tracking-tight">{t('Messages')}</h1>{p.manager && <Card className="mb-4 flex items-center gap-4 p-5"><Avatar name={p.manager.name} /><span className="flex-1"><b className="block font-semibold">{p.manager.name}</b><span className="text-[15px] text-mute">{p.contractor}</span></span>{p.manager.phone && <a href={`tel:${p.manager.phone.replace(/\s/g, '')}`} aria-label={t('Call {0}', p.manager.name)} className="grid size-12 place-items-center rounded-full bg-peach text-ember"><Phone className="size-5" /></a>}</Card>}<Card className="p-5"><Chat messages={p.messages} path={`/portal/projects/${p.id}/messages`} /></Card></div>} /><Route path="*" element={<Navigate to="/home" replace />} /></Routes>
          )}</Load>} />
        </Routes>
      </main>
      <nav aria-label={t('Main')} className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 grid h-18 grid-cols-5 items-center rounded-full bg-white/95 px-2 shadow-lift backdrop-blur md:hidden">{link((on) => clsx('grid h-14 place-content-center justify-items-center gap-0.5 rounded-full text-xs font-medium', on ? 'text-ember' : 'text-mute'))}</nav>
    </div>
  )
}

function HomePage({ p }: { p: Home }) {
  const t = useT()
  const { user } = useAuth()
  const ask = p.decisions.filter((d) => d.kind === 'decision' && d.status === 'pending')
  return (
    <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr] lg:items-start">
      <div className="empty:hidden lg:col-span-2"><PushNudge /></div>
      <Card className="relative overflow-hidden bg-linear-to-b from-[#ffd5ba] to-white">
        <div className="p-6 pb-0 md:p-8 md:pb-0"><p className="text-[17px]">{t('Your home')}, {firstName(user!.name)}</p><h1 className="text-8xl leading-none font-semibold tracking-tighter"><Count value={p.published_progress} /><span className="text-5xl">%</span></h1><p className="text-xl font-medium">{t('complete')}</p></div>
        <Building floors={p.floors} progress={p.published_progress} className="mx-auto mt-1 h-72 w-full md:-mt-16 md:h-[430px]" />
        <dl className="grid grid-cols-2 gap-4 p-6 pt-2 md:p-8 md:pt-2"><div><dt className="text-[15px] text-mute">{t('Happening now')}</dt><dd className="text-xl font-semibold">{t(p.stage ?? 'Not started')}</dd></div><div><dt className="text-[15px] text-mute">{t('Expected finish')}</dt><dd className="text-xl font-semibold">{longDay(p.due_date)}</dd></div></dl>
      </Card>
      <div className="grid min-w-0 gap-5">
        {p.quotes?.filter((x) => x.status === 'sent').map((x) => <QuoteCard key={x.id} x={x} pid={p.id} />)}
        {ask.map((d) => <DecisionCard key={d.id} d={d} pid={p.id} />)}
        {!!p.updates.length && <Card className="p-6"><Head title={t('Latest from the site')} className="mb-3" /><ul className="grid gap-5">{p.updates.slice(0, 3).map((u, i) => <li key={u.id}><p className={i ? '' : 'text-xl leading-snug font-medium'}>{u.body}</p><p className="mt-1 text-sm text-mute">{day(u.created_at)}, {u.user?.name}</p></li>)}</ul></Card>}
        {!!p.photos.length && <section className="min-w-0"><Head title={t('Photos')} className="mb-2" /><PhotoStrip photos={p.photos} label={(x) => day(x.taken_on)} /></section>}
      </div>
    </div>
  )
}

const cost = (n: number, t: (s: string) => string) => n > 0 ? `${t('Adds to cost')}: ${inr(n)}` : n < 0 ? `${t('Reduces cost')}: ${inr(-n)}` : t('No change in cost')

/** A quotation waiting for an answer. Opening it shows every item before the yes. */
function QuoteCard({ x, pid }: { x: PortalQuote; pid: number }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return <><Card className="bg-linear-to-br from-[#e85207] to-[#b63a00] p-6 text-white"><p className="text-[15px]">{t('A quotation for you')}, {x.number}</p><h2 className="mt-1 text-2xl font-semibold tracking-tight">{x.title}</h2><p className="mt-3 text-4xl font-semibold tabular-nums">{inr(x.total)}</p><Button className="mt-5 w-full bg-white! text-ember!" onClick={() => setOpen(true)}>{t('Read and answer')}</Button></Card><QuoteSheet x={open ? x : null} pid={pid} onClose={() => setOpen(false)} /></>
}
function QuoteSheet({ x, pid, onClose }: { x: PortalQuote | null; pid: number; onClose: () => void }) {
  const t = useT()
  const toast = useToast()
  const m = useMutation({ mutationFn: (approve: boolean) => send('POST', `/portal/projects/${pid}/quotes/${x!.id}`, { approve }), onSuccess: (_, yes) => { toast(t(yes ? 'Accepted' : 'Declined')); onClose() }, onError: (e) => toast(e.message, 'bad') })
  return (
    <Sheet open={!!x} onClose={onClose} title={x?.title ?? ''} footer={x?.status === 'sent' ? <div className="grid grid-cols-2 gap-2"><Button tone="line" disabled={m.isPending} onClick={() => m.mutate(false)}>{t('Decline')}</Button><Button tone="brand" busy={m.isPending} onClick={() => m.mutate(true)}>{t('Accept {0}', inr(x.total))}</Button></div> : undefined}>
      {x && <><p className="flex items-center justify-between gap-3 text-mute"><span>{x.number}{x.valid_until && x.status === 'sent' && `, ${t('Valid until {0}', longDay(x.valid_until))}`}</span><Status s={x.status === 'sent' ? 'pending' : x.status} /></p><div className="mt-4 rounded-card bg-white p-5 [&>div:first-child]:mt-0"><Items items={x.items} /><Totals value={x.value} c={x} /></div>{x.terms && <div className="mt-4 rounded-card bg-white p-5"><h3 className="font-semibold">{t('Terms')}</h3><p className="mt-1 text-[15px] whitespace-pre-line">{x.terms}</p></div>}</>}
    </Sheet>
  )
}

function DecisionCard({ d, pid }: { d: Decision; pid: number }) {
  const t = useT()
  const [chosen, setChosen] = useState('')
  const toast = useToast()
  const m = useMutation({ mutationFn: (approve: boolean) => send('POST', `/portal/projects/${pid}/decisions/${d.id}`, { approve, ...(approve && d.options ? { chosen } : {}) }), onSuccess: (_, yes) => toast(t(yes ? 'Approved' : 'Declined')), onError: (e) => toast(e.message, 'bad') })
  return (
    <Card className="bg-linear-to-br from-[#e85207] to-[#b63a00] p-6 text-white">
      <p className="text-[15px]">{t('Your decision is needed')}{d.due_date && `, ${day(d.due_date)}`}</p><h2 className="mt-1 text-2xl font-semibold tracking-tight">{d.title}</h2>{d.details && <p className="mt-2">{d.details}</p>}{d.options ? <div role="radiogroup" aria-label={d.title} className="mt-4 grid gap-2">{d.options.map((o) => <button key={o.name} type="button" role="radio" aria-checked={chosen === o.name} onClick={() => setChosen(o.name)} className={clsx('flex min-h-14 items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-left transition', chosen === o.name ? 'bg-white text-ink' : 'bg-white/15 hover:bg-white/25')}><b className="font-semibold">{o.name}</b><span className="shrink-0 text-[15px]">{cost(o.cost_impact, t)}</span></button>)}</div> : <p className="mt-3 text-lg font-semibold">{cost(d.cost_impact, t)}</p>}
      <div className="mt-5 grid grid-cols-2 gap-2"><Button className="bg-white/20! hover:bg-white/30!" disabled={m.isPending} onClick={() => m.mutate(false)}>{t('Decline')}</Button><Button className="bg-white! text-ember!" busy={m.isPending} disabled={!!d.options && !chosen} onClick={() => m.mutate(true)}>{d.options ? t('Choose this') : t('Approve')}</Button></div>
    </Card>
  )
}

function ProgressPage({ p }: { p: Home }) {
  const t = useT()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [f, set] = useState({ title: '', details: '' })
  const m = useMutation({ mutationFn: () => send('POST', `/portal/projects/${p.id}/decisions`, f), onSuccess: () => { toast(t('Sent')); setOpen(false); set({ title: '', details: '' }) }, onError: (e) => toast(e.message, 'bad') })
  return (
    <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
      <h1 className="text-4xl font-semibold tracking-tight lg:col-span-2">{t('Progress')}</h1>
      <Card className="p-6"><Head title={t('Every stage')} className="mb-3" />{p.stages.length ? <ol className="grid gap-5">{p.stages.map((s) => <li key={s.name}><p className="mb-2 flex justify-between gap-3"><span className="font-medium">{t(s.name)}</span><span className="text-[15px] text-mute">{s.progress === 100 ? <span className="font-medium text-good">{t('Finished')}</span> : s.progress ? `${s.progress}%` : t('Not started')}</span></p><Meter value={s.progress} className="h-2.5" label={t(s.name)} /></li>)}</ol> : <Empty icon={Hammer} title={t('Stages will show up here')}>{t('Your contractor has not published the first update yet.')}</Empty>}</Card>
      <div className="grid gap-5">
        <Card className="p-6"><Head title={t('Decisions and changes')} className="mb-3" action={<Button small tone="soft" onClick={() => setOpen(true)}>{t('Ask for a change')}</Button>} />{p.decisions.length ? <ul className="grid gap-3">{p.decisions.map((d) => <li key={d.id} className="rounded-3xl bg-sunk p-4"><p className="font-semibold">{d.title}</p>{d.details && <p className="text-[15px]">{d.details}</p>}{d.chosen && <p className="font-medium">{t('You chose: {0}', d.chosen)}</p>}{(d.kind === 'decision' || d.status === 'approved') && !(d.options && d.status !== 'approved') && <p className="text-[15px] text-mute">{cost(d.cost_impact, t)}</p>}{d.response && <p className="mt-2 text-[15px]">{p.contractor}: {d.response}</p>}<div className="mt-3"><Status s={d.status} /></div></li>)}</ul> : <Empty icon={ShieldCheck} title={t('Nothing to decide')}>{t('Requests and answers are kept here for both sides.')}</Empty>}</Card>
        {!!p.photos.length && <section className="min-w-0"><Head title={t('Photos')} className="mb-2" /><PhotoStrip photos={p.photos} label={(x) => day(x.taken_on)} /></section>}
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('Ask for a change')}><FormBody onSubmit={() => m.mutate()} busy={m.isPending} label={t('Send')} disabled={!f.title.trim()}><Field label={t('What would you like to change?')}><input className="field" required maxLength={160} value={f.title} onChange={(e) => set({ ...f, title: e.target.value })} /></Field><Field label={t('More detail')}><textarea className="field h-auto py-3" rows={4} value={f.details} onChange={(e) => set({ ...f, details: e.target.value })} /></Field><p className="text-[15px] text-mute">{t('Your contractor will answer with the cost before any work starts.')}</p></FormBody></Sheet>
    </div>
  )
}

function PaymentsPage({ p }: { p: Home }) {
  const t = useT()
  const { billed, paid, bills } = p.payments
  const [quote, setQuote] = useState<PortalQuote | null>(null)
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.4fr] lg:items-start">
      <h1 className="text-4xl font-semibold tracking-tight lg:col-span-2">{t('Payments')}</h1>
      <Card className="grid gap-5 p-6"><div><p className="text-mute">{t('Paid so far')}</p><p className="text-5xl font-semibold tracking-tight tabular-nums">{inr(paid)}</p></div><Meter value={billed ? Math.round((paid / billed) * 100) : 0} label={t('Paid so far')} /><div><p className="text-mute">{t('Still to pay')}</p><p className="text-2xl font-semibold tabular-nums">{inr(billed - paid)}</p></div>
        {!!p.quotes?.length && <div className="border-t border-line pt-4"><h2 className="mb-1 font-semibold">{t('Quotations')}</h2><ul className="divide-y divide-line">{p.quotes.map((x) => <li key={x.id}><button type="button" onClick={() => setQuote(x)} className="flex w-full items-center justify-between gap-3 py-3 text-left"><span><b className="block font-medium">{x.title}</b><span className="text-[15px] text-mute tabular-nums">{inr(x.total)}</span></span><Status s={x.status === 'sent' ? 'pending' : x.status} /></button></li>)}</ul><QuoteSheet x={quote} pid={p.id} onClose={() => setQuote(null)} /></div>}</Card>
      {bills.length ? <ul className="grid gap-3">{[...bills].reverse().map((b) => <li key={b.id}><Card className="p-5"><div className="flex items-start justify-between gap-3"><span><b className="block text-lg font-semibold">{b.description ?? b.voucher_no}</b><span className="text-[15px] text-mute">{b.voucher_no}, {longDay(b.date)}{b.due > 0 && b.due_date && `. ${t('Due')}: ${longDay(b.due_date)}`}</span></span><Status s={b.status} /></div><p className="mt-3 text-2xl font-semibold tabular-nums">{inr(b.amount)}</p>{!!b.receipts.length && <ul className="mt-3 grid gap-1 border-t border-line pt-3 text-[15px] text-mute">{b.receipts.map((r) => <li key={r.voucher_no} className="flex justify-between gap-3"><span>{r.voucher_no}, {day(r.date)}, {t(r.method === 'upi' ? 'UPI' : r.method[0].toUpperCase() + r.method.slice(1))}</span><span className="tabular-nums">{inr(r.amount)}</span></li>)}</ul>}</Card></li>)}</ul> : <Card><Empty icon={IndianRupee} title={t('No bills yet')}>{t('Bills and receipts from {0} will be here.', p.contractor)}</Empty></Card>}
    </div>
  )
}

function DocumentsPage({ p }: { p: Home }) {
  const t = useT()
  return (
    <div className="grid gap-5"><h1 className="text-4xl font-semibold tracking-tight">{t('Documents')}</h1>
      {p.documents.length ? <ul className="grid gap-3 md:grid-cols-2">{p.documents.map((d) => <li key={d.id}><a href={d.url} target="_blank" rel="noreferrer" className="flex items-center gap-4 rounded-card bg-white p-5 shadow-card transition hover:shadow-lift"><span className="grid size-12 place-items-center rounded-2xl bg-peach text-ember"><FileText className="size-6" aria-hidden /></span><span><b className="block font-semibold">{d.title}</b><span className="text-[15px] text-mute capitalize">{d.category}, R{d.revision}, {day(d.created_at)}</span></span></a></li>)}</ul> : <Card><Empty icon={FileText} title={t('No documents shared yet')}>{t('Approved drawings and papers will be here.')}</Empty></Card>}
    </div>
  )
}
