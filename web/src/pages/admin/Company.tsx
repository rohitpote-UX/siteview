import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowLeft, KeyRound } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { admin, type Catalogue, type Company, type State } from '../../lib/admin'
import { longDay, today } from '../../lib/format'
import { Button, Card, Choice, Field, Head, Load, Sheet, useToast } from '../../ui/kit'
import { ago, StateChip, TestChip, useCatalogue } from './Companies'
import { DiaryCard, StartCard } from './Diary'
import { MoneyCard } from './Payments'
import { PlanRow } from './Plans'
import { FeatureSwitches, OneTime, StageEditor, stagesOk, welcome } from './parts'
import { LogList } from './Staff'

export function CompanyPage({ full }: { full: boolean }) {
  const { id = '' } = useParams()
  const cat = useCatalogue()
  const q = useQuery({ queryKey: ['admin', 'company', id], queryFn: () => admin<Company>('GET', `/companies/${id}`) })
  return <Load q={q}>{(c) => <Load q={cat}>{(k) => <Body key={c.id} c={c} cat={k} full={full} />}</Load>}</Load>
}

function useSave(id: number, done: string, after?: () => void) {
  const toast = useToast()
  const qc = useQueryClient()
  return useMutation({ mutationFn: (body: object) => admin<Company>('PATCH', `/companies/${id}`, body), onSuccess: (r) => { qc.setQueryData(['admin', 'company', String(id)], r); toast(done); after?.() }, onError: (e) => toast(e.message, 'bad') })
}

function Body({ c, cat, full }: { c: Company; cat: Catalogue; full: boolean }) {
  const u = c.usage
  return (
    <div className="grid gap-6">
      <div><Link to="/admin/companies" className="inline-flex h-11 items-center gap-2 font-medium text-mute"><ArrowLeft className="size-5" aria-hidden />Companies</Link>
        <div className="flex flex-wrap items-center gap-4"><h1 className="text-4xl font-semibold tracking-tight">{c.name}</h1><StateChip s={c.state} />{c.is_test && <TestChip />}</div>
        <p className="mt-1 text-mute">{[c.kind && cat.kinds[c.kind]?.name, c.city, `with us since ${longDay(c.created_at)}`].filter(Boolean).join(', ')}</p></div>
      <Card className="grid grid-cols-2 gap-x-4 gap-y-5 p-6 sm:grid-cols-3 lg:grid-cols-6">
        {([['People', c.max_users ? `${u.users} of ${c.max_users}` : u.users], ['Clients', u.clients], ['Running projects', c.max_projects ? `${u.projects} of ${c.max_projects}` : u.projects], ['Entries, 30 days', u.changes_30], ['Daily reports, 30 days', u.reports_30], ['Last used', ago(u.last_seen)]] as [string, string | number][]).map(([k, v]) => <div key={k}><p className="text-[15px] text-mute">{k}</p><p className="text-2xl font-semibold tracking-tight tabular-nums">{v}</p></div>)}
      </Card>
      <StartCard s={c.start} />
      <DiaryCard id={c.id} />
      {full && <MoneyCard id={c.id} />}
      <PlanRow c={c} cat={cat} full={full} />
      <Features key={c.features.join()} c={c} cat={cat} />
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <div className="grid gap-6"><Plan key={`${c.ends_on} ${c.plan?.id} ${c.max_users} ${c.max_projects}`} c={c} cat={cat} /><Access c={c} full={full} /></div>
        <div className="grid gap-6"><Owners c={c} full={full} /><Stages c={c} cat={cat} /><Card className="p-6"><Head title="History" className="mb-1" /><LogList list={c.logs} /></Card></div>
      </div>
    </div>
  )
}

function Features({ c, cat }: { c: Company; cat: Catalogue }) {
  const [on, setOn] = useState(c.features)
  const m = useSave(c.id, 'Saved. The company sees it the next time a screen opens.')
  const added = on.filter((k) => !c.features.includes(k))
  const gone = c.features.filter((k) => !on.includes(k))
  const names = (l: string[]) => l.map((k) => cat.features[k].name).join(', ')
  const pack = c.kind ? cat.kinds[c.kind]?.features : undefined
  return (
    <section className="grid gap-4">
      <Head title="Features" action={pack && <Button small tone="line" onClick={() => setOn(Object.keys(cat.features).filter((k) => pack.includes(k)))}>Usual set for this business</Button>} />
      <p className="-mt-3 max-w-3xl text-mute">Switch on only what this client needs. The rest does not appear in their app at all. Switching something off never deletes anything: it comes back exactly as it was.</p>
      <FeatureSwitches cat={cat} on={on} onChange={setOn} notes={{ bill_reading: !cat.bill_reading_ready ? 'Not set up on this server yet' : !c.bill_reading_agreed && 'Waiting for the owner to agree in Settings' }} />
      {(added.length > 0 || gone.length > 0) && (
        <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-card bg-ink p-4 pl-6 text-white shadow-lift">
          <p role="status">{added.length > 0 && <span className="block"><b className="font-semibold">On:</b> {names(added)}</span>}{gone.length > 0 && <span className="block"><b className="font-semibold">Off:</b> {names(gone)}</span>}</p>
          <span className="flex gap-2"><Button small className="bg-white/15! hover:bg-white/25!" onClick={() => setOn(c.features)}>Undo</Button><Button small tone="brand" busy={m.isPending} onClick={() => m.mutate({ features: on })}>Save features</Button></span>
        </div>
      )}
    </section>
  )
}

function Plan({ c, cat }: { c: Company; cat: Catalogue }) {
  const [f, set] = useState({ name: c.name, city: c.city ?? '', gstin: c.gstin ?? '', kind: c.kind ?? '', ends_on: c.ends_on ?? '', max_users: String(c.max_users ?? ''), max_projects: String(c.max_projects ?? ''), bill_limit: String(c.bill_limit ?? ''), admin_note: c.admin_note ?? '' })
  const m = useSave(c.id, 'Saved')
  const text = (k: keyof typeof f, extra: object = {}) => <input className="field" value={f[k]} onChange={(e) => set({ ...f, [k]: e.target.value })} {...extra} />
  const num = (s: string) => (s === '' ? null : +s)
  return (
    <Card className="p-6"><form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); m.mutate({ name: f.name, city: f.city || null, gstin: f.gstin || null, kind: f.kind || null, ends_on: f.ends_on || null, max_users: num(f.max_users), max_projects: num(f.max_projects), bill_limit: num(f.bill_limit), admin_note: f.admin_note || null }) }}>
      <h2 className="text-lg font-semibold">Company and plan</h2>
      <Field label="Name">{text('name', { required: true, maxLength: 120 })}</Field>
      <div className="grid gap-5 sm:grid-cols-2"><Field label="City">{text('city', { maxLength: 80 })}</Field><Field label="GSTIN">{text('gstin', { maxLength: 15, style: { textTransform: 'uppercase' } })}</Field></div>
      <Field label="Kind of business"><select className="field" value={f.kind} onChange={(e) => set({ ...f, kind: e.target.value })}><option value="">Not set</option>{Object.entries(cat.kinds).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></Field>
      <Field label="Paid until" hint={f.ends_on && f.ends_on < today() ? 'This day has passed, so the company is read-only.' : 'After this day they can see and download everything, but not add or change anything.'}>{text('ends_on', { type: 'date' })}</Field>
      <div className="grid gap-3 sm:grid-cols-3"><Field label="Most people" hint="Empty: no limit">{text('max_users', { type: 'number', min: 1 })}</Field><Field label="Most projects" hint="Empty: no limit">{text('max_projects', { type: 'number', min: 1 })}</Field><Field label="Bill photos a month" hint={`Empty: ${cat.bill_limit}. Used: ${c.usage.bills_read}`}>{text('bill_limit', { type: 'number', min: 0 })}</Field></div>
      <Field label="Our note" hint="Only our team sees this."><textarea className="field h-auto py-3" rows={3} maxLength={2000} value={f.admin_note} onChange={(e) => set({ ...f, admin_note: e.target.value })} /></Field>
      <Button type="submit" busy={m.isPending}>Save</Button>
    </form></Card>
  )
}

const ABOUT: Record<State, string> = { active: 'Everything works.', read_only: 'They can see and download everything. Nobody can add or change anything.', closed: 'Nobody in this company can sign in, clients included. Their data is kept.' }
function Access({ c, full }: { c: Company; full: boolean }) {
  const [to, setTo] = useState<State>(c.status)
  const m = useSave(c.id, 'Saved')
  const locked = !full && (c.status === 'closed')
  return (
    <Card className="grid gap-4 p-6">
      <Choice label="Access" value={to} onChange={setTo} items={([['active', 'Active'], ['read_only', 'Read-only'], ['closed', 'Closed']] as [State, string][]).filter(([k]) => full || k !== 'closed').map(([id, label]) => ({ id, label }))} />
      <p className="text-[15px] text-mute">{locked ? 'Only a full admin can reopen this company.' : ABOUT[to]}</p>
      {to !== c.status && !locked && <Button tone={to === 'closed' ? 'bad' : 'brand'} busy={m.isPending} onClick={() => { if (to !== 'closed' || confirm(`Close ${c.name}? Everyone is signed out now and cannot sign in again until a full admin reopens it.`)) m.mutate({ status: to }) }}>{to === 'closed' ? 'Close this company' : to === 'read_only' ? 'Make it read-only' : 'Make it active'}</Button>}
    </Card>
  )
}

function Owners({ c, full }: { c: Company; full: boolean }) {
  const [who, setWho] = useState<Company['owners'][number] | null>(null)
  return (
    <Card className="p-6"><Head title="Owner" className="mb-1" />
      <ul className="divide-y divide-line">{c.owners.map((o) => <li key={o.id} className={clsx('flex flex-wrap items-center justify-between gap-3 py-3', !o.is_active && 'opacity-60')}><span className="min-w-0"><b className="block font-semibold">{o.name}</b><span className="block truncate text-[15px] text-mute">{o.email}</span>{o.phone && <a href={`tel:${o.phone.replace(/\s/g, '')}`} className="text-[15px] text-ember">{o.phone}</a>}</span>{full && <Button small tone="line" icon={KeyRound} onClick={() => setWho(o)}>New password</Button>}</li>)}</ul>
      <p className="mt-2 text-sm text-mute">{full ? 'The owner sees in their own history that you made a new password, and why.' : 'Ask a full admin if the owner has forgotten the password.'}</p>
      <Sheet open={!!who} onClose={() => setWho(null)} title="New password for the owner">{who && <Reset c={c} o={who} onDone={() => setWho(null)} />}</Sheet>
    </Card>
  )
}
function Reset({ c, o, onDone }: { c: Company; o: Company['owners'][number]; onDone: () => void }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const m = useMutation({ mutationFn: () => admin<{ password: string }>('POST', `/companies/${c.id}/owners/${o.id}/password`, { reason }), onError: (e) => toast(e.message, 'bad') })
  if (m.data) return <OneTime title={`Send this to ${o.name}.`} lines={welcome(o.name, o.email, m.data.password, true)} onDone={onDone} />
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
      <p>Make sure you are really speaking to {o.name}. Whoever has this password can open everything in {c.name}. The old password stops working and the owner is signed out everywhere.</p>
      <Field label="Why?" hint="The owner can read this."><input className="field" required minLength={5} maxLength={200} placeholder="Forgot the password, called from the number on file" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <Button type="submit" tone="brand" busy={m.isPending} disabled={reason.trim().length < 5}>Make a new password</Button>
    </form>
  )
}

function Stages({ c, cat }: { c: Company; cat: Catalogue }) {
  const [v, setV] = useState(c.stages ?? cat.stages)
  const m = useSave(c.id, 'Saved. New projects will use these stages.')
  return (
    <Card className="p-6"><details><summary className="min-h-8 cursor-pointer text-lg font-semibold">Stages of a new project</summary>
      <p className="mt-1 mb-4 text-mute">{c.stages ? 'This company has its own stages.' : 'These are the standard stages.'} Projects that already exist do not change.</p>
      <StageEditor value={v} onChange={setV} />
      <div className="mt-4 flex flex-wrap gap-2"><Button small busy={m.isPending} disabled={!stagesOk(v)} onClick={() => m.mutate({ stages: v })}>Save stages</Button>{c.stages && <Button small tone="line" disabled={m.isPending} onClick={() => { setV(cat.stages); m.mutate({ stages: null }) }}>Use the standard stages</Button>}</div>
    </details></Card>
  )
}
