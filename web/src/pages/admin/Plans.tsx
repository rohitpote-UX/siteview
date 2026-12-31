import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowLeft, Check, Layers, Plus } from 'lucide-react'
import { useState } from 'react'
import { admin, type Catalogue, type Company, type Every, type Plan } from '../../lib/admin'
import { toPaise } from '../../lib/format'
import { Button, Card, Choice, Empty, Field, Head, Load, Sheet, useToast } from '../../ui/kit'
import { useCatalogue } from './Companies'
import { FeatureSwitches } from './parts'
import { priceText } from './Payments'

export const usePlans = (on = true) => useQuery({ queryKey: ['admin', 'plans'], queryFn: () => admin<Plan[]>('GET', '/plans'), enabled: on })
const limits = (p: Pick<Plan, 'max_users' | 'max_projects'>) => [p.max_users ? `up to ${p.max_users} people` : 'any number of people', p.max_projects ? `${p.max_projects} running ${p.max_projects === 1 ? 'project' : 'projects'}` : 'any number of projects'].join(', ')
export const PlanText = ({ p, cat }: { p: Pick<Plan, 'features' | 'max_users' | 'max_projects'>; cat: Catalogue }) => {
  const extra = p.features.filter((k) => !cat.core.includes(k)).map((k) => cat.features[k]?.name)
  return <><span className="block text-[15px] text-mute">{p.features.length} features, {limits(p)}</span><span className="mt-1 block text-[15px]">{extra.length ? `With ${extra.join(', ')}` : 'Basic features only'}</span></>
}

/** Our price list. A plan is copied to a company when it is given, so editing one never surprises a client. */
export function Plans() {
  const q = usePlans()
  const cat = useCatalogue()
  const [edit, setEdit] = useState<Plan | Draft | null>(null)
  return <Load q={cat}>{(c) => edit ? <PlanForm key={'id' in edit ? edit.id : 'new'} cat={c} p={edit} onDone={() => setEdit(null)} /> : (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4"><h1 className="text-4xl font-semibold tracking-tight">Plans</h1><Button tone="brand" icon={Plus} onClick={() => setEdit(draft(c))}>Add a plan</Button></div>
      <p className="-mt-2 max-w-3xl text-mute">Set the features, limits and price once, then choose the plan when you add a company. You can still change single features for one client.</p>
      <Load q={q}>{(list) => list.length ? (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{list.map((p) => (
          <li key={p.id}><button type="button" onClick={() => { setEdit(p); scrollTo(0, 0) }} className={clsx('h-full w-full rounded-card bg-white p-6 text-left shadow-card transition hover:shadow-lift', !p.is_active && 'opacity-60')}>
            <span className="flex justify-between gap-3"><b className="text-xl font-semibold">{p.name}</b><span className="text-[15px] text-mute">{p.is_active ? `${p.clients} ${p.clients === 1 ? 'client' : 'clients'}` : 'Not offered'}</span></span>
            <span className={clsx('mt-1 mb-3 block text-lg font-semibold', p.price === null && 'text-warn')}>{priceText(p.price, p.price_every)}</span>
            {p.about && <span className="mb-2 block">{p.about}</span>}<PlanText p={p} cat={c} /></button></li>))}</ul>
      ) : <Card><Empty icon={Layers} title="No plans yet">Start with three suggested plans and put your own prices on them, or make one yourself.<Suggested cat={c} /></Empty></Card>}</Load>
    </div>
  )}</Load>
}

type Draft = Omit<Plan, 'id' | 'clients' | 'is_active'>
const draft = (c: Catalogue): Draft => ({ name: '', about: null, price: null, price_every: 'month', features: c.core, max_users: null, max_projects: null, bill_limit: null })

function Suggested({ cat }: { cat: Catalogue }) {
  const toast = useToast()
  const qc = useQueryClient()
  const three: Partial<Draft>[] = [
    { name: 'Basic', about: 'For a small contractor who wants to leave the notebook.', features: [...cat.core, 'petty_cash'], max_users: 5, max_projects: 3 },
    { name: 'Pro', about: 'For a growing company with its own site staff.', features: [...cat.core, 'petty_cash', 'snags', 'checklists', 'quotes', 'subcontracts', 'leads'], max_users: 25, max_projects: 15 },
    { name: 'Full', about: 'Everything, without limits.', features: Object.keys(cat.features) },
  ]
  // One after the other, so they are listed in this order.
  const m = useMutation({ mutationFn: async () => { let r: Plan[] = []; for (const p of three) r = await admin<Plan[]>('POST', '/plans', { ...draft(cat), ...p }); return r }, onSuccess: (r) => { qc.setQueryData(['admin', 'plans'], r); toast('Three plans added. Now set their prices.') }, onError: (e) => toast(e.message, 'bad') })
  return <Button className="mt-5" busy={m.isPending} onClick={() => m.mutate()}>Add Basic, Pro and Full</Button>
}

function PlanForm({ cat, p, onDone }: { cat: Catalogue; p: Plan | Draft; onDone: () => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const old = 'id' in p ? p : null
  const [f, set] = useState({ name: p.name, about: p.about ?? '', price: p.price === null ? '' : String(p.price / 100), every: p.price_every as Every, max_users: String(p.max_users ?? ''), max_projects: String(p.max_projects ?? ''), bill_limit: String(p.bill_limit ?? '') })
  const [on, setOn] = useState(p.features)
  const num = (s: string) => (s === '' ? null : +s)
  const m = useMutation({
    mutationFn: (extra: object = {}) => admin<Plan[]>(old ? 'PATCH' : 'POST', old ? `/plans/${old.id}` : '/plans', { name: f.name, about: f.about || null, price: f.price === '' ? null : toPaise(f.price), price_every: f.every, features: on, max_users: num(f.max_users), max_projects: num(f.max_projects), bill_limit: num(f.bill_limit), ...extra }),
    onSuccess: (r) => { qc.setQueryData(['admin', 'plans'], r); toast('Saved'); onDone(); scrollTo(0, 0) }, onError: (e) => toast(e.message, 'bad'),
  })
  const text = (k: keyof typeof f, extra: object = {}) => <input className="field" value={f[k]} onChange={(e) => set({ ...f, [k]: e.target.value })} {...extra} />
  return (
    <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); m.mutate({}) }}>
      <div><button type="button" onClick={onDone} className="inline-flex h-11 items-center gap-2 font-medium text-mute"><ArrowLeft className="size-5" aria-hidden />Plans</button><h1 className="text-4xl font-semibold tracking-tight">{old ? old.name : 'Add a plan'}</h1>
        {!!old?.clients && <p className="mt-2 max-w-2xl text-mute">{old.clients === 1 ? '1 client has' : `${old.clients} clients have`} this plan. They keep what they have now. To give them the new version, open the company and choose the plan again.</p>}</div>
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <Card className="grid gap-5 p-6"><Field label="Name">{text('name', { required: true, maxLength: 60 })}</Field><Field label="Who is it for?">{text('about', { maxLength: 200 })}</Field>
          <div className="grid gap-3 sm:grid-cols-3"><Field label="Most people" hint="Empty: no limit">{text('max_users', { type: 'number', min: 1 })}</Field><Field label="Most projects" hint="Empty: no limit">{text('max_projects', { type: 'number', min: 1 })}</Field><Field label="Bill photos a month" hint={`Empty: ${cat.bill_limit}`}>{text('bill_limit', { type: 'number', min: 0 })}</Field></div></Card>
        <Card className="grid gap-5 p-6"><Field label="Price without GST (₹)" hint="Leave empty if you have not decided.">{text('price', { type: 'number', inputMode: 'decimal', min: 0, step: '0.01' })}</Field>
          <Choice label="How often?" value={f.every} onChange={(every) => set({ ...f, every })} items={[{ id: 'month', label: 'Every month' }, { id: 'quarter', label: 'Every 3 months' }, { id: 'half', label: 'Every 6 months' }, { id: 'year', label: 'Every year' }]} /></Card>
      </div>
      <FeatureSwitches cat={cat} on={on} onChange={setOn} />
      <div className="flex flex-wrap justify-between gap-3">{old ? <Button tone="line" disabled={m.isPending} onClick={() => m.mutate({ is_active: !old.is_active })}>{old.is_active ? 'Stop offering this plan' : 'Offer this plan again'}</Button> : <span />}<Button type="submit" tone="brand" icon={Check} busy={m.isPending} disabled={!on.length}>Save plan</Button></div>
    </form>
  )
}

/** On a company's page. Says exactly what will change before it does. */
export function PlanPicker({ c, cat, onDone }: { c: Company; cat: Catalogue; onDone: () => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const q = usePlans()
  const [id, setId] = useState<number | null>(null)
  const m = useMutation({ mutationFn: () => admin<Company>('PUT', `/companies/${c.id}/plan`, { plan_id: id }), onSuccess: (r) => { qc.setQueryData(['admin', 'company', String(c.id)], r); toast('Plan changed'); onDone() }, onError: (e) => toast(e.message, 'bad') })
  const names = (l: string[]) => l.map((k) => cat.features[k].name).join(', ')
  return <Load q={q} rows={2}>{(all) => {
    const list = all.filter((p) => p.is_active)
    const p = list.find((x) => x.id === id)
    const on = p?.features.filter((k) => !c.features.includes(k)) ?? []
    const off = p ? c.features.filter((k) => !p.features.includes(k)) : []
    return (
      <div className="grid gap-4">
        {!list.length && <p className="text-mute">You have no plans yet. Make them under Plans.</p>}
        {list.map((x) => <button key={x.id} type="button" aria-pressed={x.id === id} onClick={() => setId(x.id)} className={clsx('rounded-card border-2 bg-white p-5 text-left', x.id === id ? 'border-[#d94800]' : 'border-transparent')}><span className="flex flex-wrap justify-between gap-x-3"><b className="font-semibold">{x.name}</b><span className="font-semibold">{priceText(x.price, x.price_every)}</span></span><PlanText p={x} cat={cat} /></button>)}
        {p && <div role="status" className="rounded-card bg-sunk p-5 text-[15px]">
          {on.length > 0 && <p><b className="font-semibold">Switches on:</b> {names(on)}</p>}{off.length > 0 && <p><b className="font-semibold">Switches off:</b> {names(off)}. Nothing is deleted.</p>}{!on.length && !off.length && <p>The features stay the same.</p>}
          <p className="mt-2">The price becomes {priceText(p.price, p.price_every).toLowerCase()}. The limit is {limits(p)}. “Paid until” does not change.</p></div>}
        <Button tone="brand" busy={m.isPending} disabled={!p} onClick={() => m.mutate()}>{p ? `Move to ${p.name}` : 'Choose a plan'}</Button>
      </div>
    )
  }}</Load>
}

export function PlanRow({ c, cat, full }: { c: Company; cat: Catalogue; full: boolean }) {
  const [open, setOpen] = useState(false)
  if (!c.plan && !full) return null
  const same = c.plan && JSON.stringify([...c.plan.features].sort()) === JSON.stringify([...c.features].sort())
  return (
    <Card className="flex flex-wrap items-center justify-between gap-4 p-6"><div><Head title={c.plan ? `Plan: ${c.plan.name}` : 'No plan chosen'} className="min-h-0!" /><p className="text-[15px] text-mute">{!c.plan ? 'This company was set up by hand.' : same ? 'Features are the same as in the plan.' : 'Features were changed for this client, or the plan was changed later.'}</p></div>
      {full && <Button small tone="line" onClick={() => setOpen(true)}>{c.plan ? 'Change plan' : 'Choose a plan'}</Button>}
      <Sheet open={open} onClose={() => setOpen(false)} title="Choose a plan"><PlanPicker c={c} cat={cat} onDone={() => setOpen(false)} /></Sheet></Card>
  )
}
