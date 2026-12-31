import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { Plus, Truck } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FormBody } from '../forms/forms'
import { get, send } from '../lib/api'
import { useAuth } from '../lib/auth'
import { day, daysUntil, inr, toPaise } from '../lib/format'
import { t, useT } from '../lib/i18n'
import type { Machine, Party, Project } from '../lib/types'
import { Button, Card, Choice, Empty, Field, Load, Sheet, useToast } from '../ui/kit'

export default function Machines() {
  const t = useT()
  const { can } = useAuth()
  const manage = can('project.manage', 'finance.record')
  const [open, setOpen] = useState<Machine | 'new' | null>(null)
  const q = useQuery({ queryKey: ['machines'], queryFn: () => get<Machine[]>('/machines') })
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2"><h1 className="text-4xl font-semibold tracking-tight">{t('Machines')}</h1>{manage && <Button icon={Plus} onClick={() => setOpen('new')}>{t('Add machine')}</Button>}</div>
      <Load q={q}>{(list) => list.length ? <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{list.map((x) => {
        const late = x.is_active && x.return_on && daysUntil(x.return_on) <= 2
        return <li key={x.id} className={clsx('flex h-full flex-col gap-3 rounded-card bg-white p-5 shadow-card', !x.is_active && 'opacity-60')}>
          <span className="flex items-start gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-peach text-ember"><Truck className="size-5" aria-hidden /></span><span className="min-w-0 flex-1"><b className="block font-semibold">{x.name}</b><span className="block text-[15px] text-mute">{x.hired ? t('Hired from {0}', x.party?.name ?? t('someone')) : t('Our own')}{!x.is_active && `, ${t('not in use')}`}</span></span>{x.rate !== undefined && x.rate > 0 && <span className="text-right text-[15px]"><b className="block font-semibold tabular-nums">{inr(x.rate)}</b><span className="text-mute">{x.unit === 'hour' ? t('an hour') : t('a day')}</span></span>}</span>
          <span className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-[15px]"><span>{x.project ? <Link to={`/projects/${x.project.id}/machines`} className="font-medium text-ember">{x.project.name}</Link> : <span className="text-mute">{t('Not at a site')}</span>}{x.return_on && x.is_active && <span className={clsx('block', late ? 'font-medium text-bad' : 'text-mute')}>{t('goes back {0}', day(x.return_on))}</span>}</span>{manage && <Button small tone="line" onClick={() => setOpen(x)}>{t('Change')}</Button>}</span></li>
      })}</ul> : <Card><Empty icon={Truck} title={t('No machines yet')}>{t('Add what you own and what you hire. You get a reminder before a hired machine has to go back.')}</Empty></Card>}</Load>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open === 'new' ? t('Add machine') : open?.name ?? ''}>{open && <MachineForm key={open === 'new' ? 0 : open.id} m={open === 'new' ? null : open} onDone={() => setOpen(null)} />}</Sheet>
    </div>
  )
}

function MachineForm({ m, onDone }: { m: Machine | null; onDone: () => void }) {
  const toast = useToast()
  const projects = useQuery({ queryKey: ['projects'], queryFn: () => get<Project[]>('/projects') })
  const parties = useQuery({ queryKey: ['parties'], queryFn: () => get<Party[]>('/parties') })
  const [f, set] = useState({ name: m?.name ?? '', hired: m?.hired ?? true, party_id: m?.party_id ?? 0, unit: m?.unit ?? 'hour' as Machine['unit'], rate: m?.rate ? String(m.rate / 100) : '', project_id: m?.project_id ?? 0, return_on: m?.return_on ?? '' })
  const save = useMutation({
    mutationFn: (active?: boolean) => send(m ? 'PATCH' : 'POST', `/machines${m ? `/${m.id}` : ''}`, active === undefined ? { ...f, party_id: (f.hired && f.party_id) || null, rate: toPaise(f.rate || 0), project_id: f.project_id || null, return_on: (f.hired && f.return_on) || null } : { is_active: active }),
    onSuccess: () => { toast(t('Saved')); onDone() }, onError: (e) => toast(e.message, 'bad'),
  })
  return (
    <FormBody onSubmit={() => save.mutate(undefined)} busy={save.isPending} label={t('Save')} disabled={!f.name.trim()}>
      <Field label={t('Name')}><input className="field" required maxLength={80} placeholder={t('JCB, mixer, shuttering set')} value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} /></Field>
      <Choice label={t('Whose is it?')} value={f.hired ? 'hired' : 'own'} onChange={(v) => set({ ...f, hired: v === 'hired' })} items={[{ id: 'hired', label: t('Hired') }, { id: 'own', label: t('Our own') }]} />
      {f.hired && <Field label={t('Hired from')}><select className="field" value={f.party_id} onChange={(e) => set({ ...f, party_id: +e.target.value })}><option value={0}>{t('Not in the list')}</option>{parties.data?.filter((x) => x.type !== 'client').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
      <Choice label={t('Counted by')} value={f.unit} onChange={(unit) => set({ ...f, unit })} items={[{ id: 'hour', label: t('Hour') }, { id: 'day', label: t('Day') }]} />
      <Field label={f.unit === 'hour' ? t('Rate for an hour (₹)') : t('Rate for a day (₹)')} hint={m ? t('A new rate counts from the next entry.') : undefined}><input className="field" type="number" inputMode="decimal" min="0" step="0.01" value={f.rate} onChange={(e) => set({ ...f, rate: e.target.value })} /></Field>
      <Field label={t('Which site is it at?')}><select className="field" value={f.project_id} onChange={(e) => set({ ...f, project_id: +e.target.value })}><option value={0}>{t('Not at a site')}</option>{projects.data?.filter((x) => x.status !== 'completed' || x.id === f.project_id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
      {f.hired && <Field label={t('Has to go back on')}><input type="date" className="field" value={f.return_on} onChange={(e) => set({ ...f, return_on: e.target.value })} /></Field>}
      {m && <Button tone="line" disabled={save.isPending} onClick={() => save.mutate(!m.is_active)}>{m.is_active ? t('No longer used') : t('In use again')}</Button>}
    </FormBody>
  )
}
