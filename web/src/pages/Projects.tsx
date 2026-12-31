import { useMutation, useQuery } from '@tanstack/react-query'
import { Building2, Plus } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FormBody } from '../forms/forms'
import { get, send } from '../lib/api'
import { useAuth } from '../lib/auth'
import { inr, toPaise, today } from '../lib/format'
import { t, useT } from '../lib/i18n'
import type { Project, Ref, Role } from '../lib/types'
import { Button, Card, Choice, Empty, Field, Load, Sheet, Tabs, useToast } from '../ui/kit'
import { ProjectCard } from '../ui/parts'

const KINDS = ['residential', 'commercial', 'renovation', 'interior', 'industrial', 'infrastructure', 'civil', 'institutional']

export default function Projects() {
  const q = useQuery({ queryKey: ['projects'], queryFn: () => get<Project[]>('/projects') })
  const { can } = useAuth()
  const t = useT()
  const go = useNavigate()
  const [tab, setTab] = useState<'open' | 'done'>('open')
  const [creating, setCreating] = useState(false)
  return (
    <div className="grid gap-6">
      <div className="flex items-center justify-between gap-4 pt-2"><h1 className="text-4xl font-semibold tracking-tight">{t('Projects')}</h1>{can('project.manage') && <Button icon={Plus} onClick={() => setCreating(true)}>{t('New project')}</Button>}</div>
      <Load q={q}>
        {(all) => {
          const done = all.filter((p) => p.status === 'completed')
          const list = tab === 'done' ? done : all.filter((p) => p.status !== 'completed')
          return <>
            {!!done.length && <Tabs value={tab} onChange={setTab} className="justify-self-start" items={[{ id: 'open', label: t('Open'), count: all.length - done.length }, { id: 'done', label: t('Completed'), count: done.length }]} />}
            {list.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{list.map((p) => <ProjectCard key={p.id} p={p} />)}</div> : <Card><Empty icon={Building2} title={t('No projects here')}>{can('project.manage') ? t('Add a project to start tracking work, people and money.') : t('You will see projects once a manager adds you.')}</Empty></Card>}
          </>
        }}
      </Load>
      <NewProject open={creating} onClose={() => setCreating(false)} onCreated={(id) => go(`/projects/${id}`)} />
    </div>
  )
}

export function NewProject({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: number) => void }) {
  return <Sheet open={open} onClose={onClose} title={t('New project')}><ProjectForm onDone={(id) => { onClose(); onCreated(id) }} /></Sheet>
}

type Mate = Ref & { role: Role; is_active: boolean }
export function ProjectForm({ project, members, onDone }: { project?: Project; members?: number[]; onDone: (id: number) => void }) {
  const toast = useToast()
  const { can } = useAuth()
  const team = useQuery({ queryKey: ['team'], queryFn: () => get<Mate[]>('/team') })
  const [f, set] = useState({
    name: project?.name ?? '', client_name: project?.client_name ?? '', location: project?.location ?? '', category: project?.category ?? 'residential', status: project?.status ?? 'active', floors: project?.floors ?? 2,
    start_date: project?.start_date ?? today(), due_date: project?.due_date ?? today(300), contract: project?.contract_amount ? String(project.contract_amount / 100) : '', budget: project?.budget ? String(project.budget / 100) : '', manager_id: project?.manager_id ?? 0,
  })
  const [who, setWho] = useState<number[]>(members ?? [])
  const money = !project || can('finance.approve')
  const m = useMutation({
    mutationFn: () => {
      const { contract, budget, ...rest } = f
      return send<{ id: number }>(project ? 'PATCH' : 'POST', project ? `/projects/${project.id}` : '/projects', { ...rest, manager_id: f.manager_id || null, member_ids: who, ...(money ? { budget: toPaise(budget || 0), ...(can('income.view') ? { contract_amount: toPaise(contract || 0) } : {}) } : {}) })
    },
    onSuccess: (r) => { toast(project ? t('Project saved') : t('Project created')); onDone(project?.id ?? r.id) }, onError: (e) => toast(e.message, 'bad'),
  })
  const rupees = (k: 'contract' | 'budget', label: string) => <Field label={t(label)} hint={+f[k] > 0 ? inr(toPaise(f[k])) : undefined}><input className="field" type="number" inputMode="numeric" min="0" value={f[k]} onChange={(e) => set({ ...f, [k]: e.target.value })} /></Field>
  return (
    <FormBody onSubmit={() => m.mutate()} busy={m.isPending} label={project ? t('Save changes') : t('Create project')} disabled={!f.name.trim() || f.due_date <= f.start_date}>
      <Field label={t('Project name')}><input className="field" required maxLength={120} value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('Starts')}><input className="field px-3" type="date" required value={f.start_date} onChange={(e) => set({ ...f, start_date: e.target.value })} /></Field>
        <Field label={t('Finishes')} error={f.due_date <= f.start_date ? t('Must be after the start') : undefined}><input className="field px-3" type="date" required value={f.due_date} onChange={(e) => set({ ...f, due_date: e.target.value })} /></Field>
      </div>
      {money && <div className={can('income.view') ? 'grid grid-cols-2 items-start gap-3' : ''}>{can('income.view') && rupees('contract', 'Client pays (₹)')}{rupees('budget', 'Your budget (₹)')}</div>}
      <Field label={t('Client')}><input className="field" value={f.client_name} onChange={(e) => set({ ...f, client_name: e.target.value })} /></Field>
      <Field label={t('Site address')}><input className="field" value={f.location} onChange={(e) => set({ ...f, location: e.target.value })} /></Field>
      <Choice label={t('Kind of work')} value={f.category} onChange={(v) => set({ ...f, category: v })} items={KINDS.map((k) => ({ id: k, label: k[0].toUpperCase() + k.slice(1) }))} />
      <Field label={t('Floors above ground')}><input className="field" type="number" min="1" max="12" required value={f.floors} onChange={(e) => set({ ...f, floors: +e.target.value })} /></Field>
      {project && <Choice label={t('Status')} value={f.status} onChange={(v) => set({ ...f, status: v })} items={[{ id: 'planning', label: t('Planning') }, { id: 'active', label: t('Active') }, { id: 'on_hold', label: t('On hold') }, { id: 'completed', label: t('Completed') }]} />}
      <Field label={t('Who runs it?')}><select className="field" value={f.manager_id} onChange={(e) => set({ ...f, manager_id: +e.target.value })}><option value={0}>{t('Choose later')}</option>{team.data?.filter((u) => u.is_active && ['owner', 'admin', 'manager', 'engineer'].includes(u.role)).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
      <fieldset><legend className="mb-2 text-[15px] font-medium">{t('Who can open it?')}</legend>
        <div className="grid gap-1">{team.data?.filter((u) => u.is_active && !['owner', 'admin', 'accountant', 'purchase'].includes(u.role)).map((u) => <label key={u.id} className="flex min-h-12 items-center gap-3 rounded-2xl bg-white px-4"><input type="checkbox" className="size-5 accent-[#d94800]" checked={who.includes(u.id)} onChange={(e) => setWho(e.target.checked ? [...who, u.id] : who.filter((x) => x !== u.id))} /><span className="flex-1">{u.name}</span><span className="text-sm text-mute">{t(u.role[0].toUpperCase() + u.role.slice(1))}</span></label>)}</div>
        <p className="mt-2 text-sm text-mute">{t('Owners, admins, accounts and purchase can open every project.')}</p>
      </fieldset>
    </FormBody>
  )
}
