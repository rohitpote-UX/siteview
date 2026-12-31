import { useMutation } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ApiError } from '../../lib/api'
import { admin, type Catalogue } from '../../lib/admin'
import { today } from '../../lib/format'
import { Button, Card, Choice, Field, Load } from '../../ui/kit'
import { useCatalogue } from './Companies'
import { PlanText } from './Plans'
import { FeatureSwitches, OneTime, StageEditor, stagesOk, welcome } from './parts'

const STEPS = ['Business', 'Features', 'Owner and plan']

/** Three short steps. The kind of business fills in most of it. */
export function NewCompany() {
  const cat = useCatalogue()
  return <Load q={cat}>{(c) => <Wizard cat={c} />}</Load>
}

function Wizard({ cat }: { cat: Catalogue }) {
  const go = useNavigate()
  const [step, setStep] = useState(0)
  const [f, set] = useState({ name: '', city: '', gstin: '', kind: '', owner: '', email: '', phone: '', language: 'en' as 'en' | 'mr' | 'hi', ends_on: '', max_users: '', max_projects: '', admin_note: '' })
  const [on, setOn] = useState<string[]>(cat.core)
  const [stages, setStages] = useState<[string, number][]>(cat.stages)
  const [plan, setPlan] = useState<number | null>(null)
  const givePlan = (p: Catalogue['plans'][number]) => { if (plan === p.id) { setPlan(null); return } setPlan(p.id); setOn(p.features); set({ ...f, max_users: String(p.max_users ?? ''), max_projects: String(p.max_projects ?? '') }) }
  const pick = (k: string) => { set({ ...f, kind: k }); if (!plan) setOn(cat.kinds[k].features); setStages(cat.kinds[k].stages ?? cat.stages) }
  const m = useMutation({
    mutationFn: () => admin<{ id: number; password: string }>('POST', '/companies', {
      name: f.name, city: f.city || null, gstin: f.gstin || null, kind: f.kind || null, features: on, plan_id: plan, stages: JSON.stringify(stages) === JSON.stringify(cat.stages) ? null : stages,
      ends_on: f.ends_on || null, max_users: +f.max_users || null, max_projects: +f.max_projects || null, admin_note: f.admin_note || null,
      owner: { name: f.owner, email: f.email, phone: f.phone || null, language: f.language },
    }),
    onError: (e) => { if (e instanceof ApiError && (e.fields.name || e.fields.gstin)) setStep(0) },
  })
  const err = (k: string) => (m.error instanceof ApiError ? m.error.fields[k]?.[0] : undefined)
  const text = (k: 'name' | 'city' | 'gstin' | 'owner' | 'email' | 'phone' | 'ends_on' | 'max_users' | 'max_projects', extra: object = {}) => <input className="field" value={f[k]} onChange={(e) => set({ ...f, [k]: e.target.value })} {...extra} />

  if (m.data) return <Card className="mx-auto max-w-lg p-7"><h1 className="mb-3 flex items-center gap-3 text-3xl font-semibold tracking-tight"><span className="grid size-10 place-items-center rounded-full bg-goodbg text-good"><Check className="size-6" aria-hidden /></span>{f.name} is ready</h1><OneTime title={`Send this to ${f.owner}.`} lines={welcome(f.owner, f.email, m.data.password)} done="Open the company" onDone={() => go(`/admin/companies/${m.data.id}`)} /></Card>

  return (
    <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); if (step < 2) { setStep(step + 1); scrollTo(0, 0) } else m.mutate() }}>
      <div><Link to="/admin/companies" className="inline-flex h-11 items-center gap-2 font-medium text-mute"><ArrowLeft className="size-5" aria-hidden />Companies</Link><h1 className="text-4xl font-semibold tracking-tight">Add a company</h1></div>
      <ol className="flex gap-2">{STEPS.map((s, i) => <li key={s} aria-current={i === step ? 'step' : undefined} className="flex-1"><button type="button" disabled={i >= step} onClick={() => setStep(i)} className="w-full text-left"><span className={clsx('block h-2 rounded-full', i <= step ? 'bg-[#d94800]' : 'bg-white hatch')} /><span className={clsx('mt-1.5 block text-[15px]', i <= step ? 'font-medium' : 'text-mute')}>{s}</span></button></li>)}</ol>

      {step === 0 && <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr] lg:items-start">
        <Card className="grid gap-5 p-6">
          <Field label="Company name" error={err('name')}>{text('name', { required: true, maxLength: 120, autoFocus: true })}</Field>
          <Field label="City">{text('city', { maxLength: 80 })}</Field>
          <Field label="GSTIN" hint="Shown on quotations. Can be added later." error={err('gstin')}>{text('gstin', { maxLength: 15, style: { textTransform: 'uppercase' } })}</Field>
        </Card>
        <fieldset><legend className="mb-3 text-lg font-semibold">What kind of business is it?</legend><p className="mb-3 text-mute">This picks the usual features. You can change every one in the next step.</p>
          <div className="grid gap-3 sm:grid-cols-2">{Object.entries(cat.kinds).map(([k, v]) => <button key={k} type="button" aria-pressed={f.kind === k} onClick={() => pick(k)} className={clsx('rounded-card border-2 bg-white p-5 text-left shadow-card transition', f.kind === k ? 'border-[#d94800]' : 'border-transparent hover:shadow-lift')}><b className="block font-semibold">{v.name}</b><span className="mt-1 block text-[15px] text-mute">{[...v.features.filter((x) => !cat.core.includes(x)).map((x) => cat.features[x].name), ...cat.core.filter((x) => !v.features.includes(x)).map((x) => `no ${cat.features[x].name.toLowerCase()}`)].join(', ')}</span></button>)}</div>
        </fieldset>
      </div>}

      {step === 1 && <div className="grid gap-5">
        {cat.plans.length > 0 && <fieldset><legend className="text-lg font-semibold">Choose a plan</legend><p className="mb-3 text-mute">It sets the features, limits and price. You can still change single features below, or skip this.</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{cat.plans.map((p) => <button key={p.id} type="button" aria-pressed={plan === p.id} onClick={() => givePlan(p)} className={clsx('rounded-card border-2 bg-white p-5 text-left shadow-card transition', plan === p.id ? 'border-[#d94800]' : 'border-transparent hover:shadow-lift')}><b className="block font-semibold">{p.name}</b><PlanText p={p} cat={cat} /></button>)}</div></fieldset>}
        <FeatureSwitches cat={cat} on={on} onChange={setOn} notes={{ bill_reading: !cat.bill_reading_ready && 'Not set up on this server yet' }} />
        <Card className="p-6"><details><summary className="min-h-8 cursor-pointer text-lg font-semibold">Stages of a new project</summary><p className="mt-1 mb-4 text-mute">Every new project starts with these. The company can still set dates for each project.</p><StageEditor value={stages} onChange={setStages} /></details></Card>
      </div>}

      {step === 2 && <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <Card className="grid gap-5 p-6"><h2 className="text-lg font-semibold">The owner</h2>
          <Field label="Name" error={err('owner.name')}>{text('owner', { required: true, maxLength: 120 })}</Field>
          <Field label="Email" hint="They sign in with this." error={err('owner.email')}>{text('email', { required: true, type: 'email' })}</Field>
          <Field label="Phone">{text('phone', { type: 'tel', maxLength: 20 })}</Field>
          <Choice label="Language" value={f.language} onChange={(v) => set({ ...f, language: v })} items={[{ id: 'en', label: 'English' }, { id: 'mr', label: 'मराठी' }, { id: 'hi', label: 'हिन्दी' }]} />
        </Card>
        <Card className="grid gap-5 p-6"><h2 className="text-lg font-semibold">The plan</h2>
          <Field label="Paid until" hint="After this day the company can see and download everything, but not add or change anything. Leave empty for no end date.">{text('ends_on', { type: 'date', min: today() })}</Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Most people" hint="Empty: no limit">{text('max_users', { type: 'number', min: 1 })}</Field><Field label="Most running projects" hint="Empty: no limit">{text('max_projects', { type: 'number', min: 1 })}</Field></div>
          <Field label="Our note" hint="Only our team sees this."><textarea className="field h-auto py-3" rows={3} maxLength={2000} value={f.admin_note} onChange={(e) => set({ ...f, admin_note: e.target.value })} /></Field>
        </Card>
      </div>}

      {m.error && <p role="alert" className="rounded-2xl bg-badbg px-4 py-3 text-bad">{m.error.message}</p>}
      <div className="flex justify-between gap-3">{step > 0 ? <Button tone="line" onClick={() => setStep(step - 1)}>Back</Button> : <span />}<Button type="submit" tone="brand" icon={step < 2 ? ArrowRight : Check} busy={m.isPending} disabled={step === 0 ? !f.kind : step === 1 ? !stagesOk(stages) : false}>{step < 2 ? 'Next' : 'Create company'}</Button></div>
    </form>
  )
}
