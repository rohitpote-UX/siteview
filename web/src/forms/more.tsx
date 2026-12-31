import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { ListChecks, Truck } from 'lucide-react'
import { useState } from 'react'
import { get, shrink } from '../lib/api'
import { useAuth } from '../lib/auth'
import { today } from '../lib/format'
import { t, useT } from '../lib/i18n'
import type { Checklist, Machine, ProjectDetail } from '../lib/types'
import { Choice, Empty, Field, VoiceArea } from '../ui/kit'
import { FormBody, PhotoPicker, useFieldEntry, type FormProps } from './forms'

type Form = [string, string | Blob, string?][]
export const useProject = (id: number) => useQuery({ queryKey: ['project', id], queryFn: () => get<ProjectDetail>(`/projects/${id}`) }).data
export const Who = ({ pid, value, onChange, label }: { pid: number; value: number; onChange: (id: number) => void; label: string }) => {
  const p = useProject(pid)
  return <Field label={label}><select className="field" value={value} onChange={(e) => onChange(+e.target.value)}><option value={0}>{t('Decide later')}</option>{p?.members.filter((x) => x.role !== 'client').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
}

/** A small defect, taken room by room. The room and the person stay filled in, because the next one is usually beside it. */
export function SnagForm({ project, onDone }: FormProps) {
  const t = useT()
  const KEY = `sv.snag.${project.id}`
  const last = JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as { location?: string; assignee_id?: number }
  const [f, set] = useState({ title: '', location: last.location ?? '', assignee_id: last.assignee_id ?? 0, due_date: today(7), severity: 'low' })
  const [files, setFiles] = useState<File[]>([])
  const m = useFieldEntry(onDone)
  const save = async () => {
    const form: Form = [['title', f.title], ['kind', 'snag'], ['severity', f.severity]]
    if (f.location) form.push(['location', f.location])
    if (f.assignee_id) form.push(['assignee_id', String(f.assignee_id)])
    if (f.due_date) form.push(['due_date', f.due_date])
    if (files[0]) form.push(['photo', await shrink(files[0]), 'photo.jpg'])
    sessionStorage.setItem(KEY, JSON.stringify({ location: f.location, assignee_id: f.assignee_id }))
    m.mutate([{ method: 'POST', path: `/projects/${project.id}/issues`, label: t('Snag: {0}', f.title), form }])
  }
  return (
    <FormBody onSubmit={save} busy={m.isPending} label={t('Save snag')} disabled={!f.title.trim()}>
      <VoiceArea label={t('What has to be fixed?')} value={f.title} onChange={(v) => set((s) => ({ ...s, title: v.slice(0, 160) }))} rows={2} required />
      <PhotoPicker files={files} onChange={(x) => setFiles(x.slice(-1))} />
      <Field label={t('Where?')}><input className="field" maxLength={120} placeholder={t('Second floor, master bathroom')} value={f.location} onChange={(e) => set({ ...f, location: e.target.value })} /></Field>
      <Who pid={project.id} label={t('Who will fix it?')} value={f.assignee_id} onChange={(assignee_id) => set({ ...f, assignee_id })} />
      <Field label={t('Fix by')}><input type="date" className="field" min={today()} value={f.due_date} onChange={(e) => set({ ...f, due_date: e.target.value })} /></Field>
      <Choice label={t('How serious?')} value={f.severity} onChange={(v) => set({ ...f, severity: v })} items={[{ id: 'low', label: t('Low') }, { id: 'medium', label: t('Medium') }, { id: 'high', label: t('High') }]} />
    </FormBody>
  )
}

type Answer = 'yes' | 'no' | 'na'
/** Go through a checklist on the spot. A "no" asks for a word about why, and the server turns it into an issue. */
export function CheckForm({ project, onDone }: FormProps) {
  const t = useT()
  const { has } = useAuth()
  const q = useQuery({ queryKey: ['checklists'], queryFn: () => get<{ checklists: Checklist[] }>('/checklists') })
  const lists = q.data?.checklists.filter((c) => c.is_active) ?? []
  const [id, setId] = useState(0)
  const [a, setA] = useState<Record<number, { a: Answer; note?: string }>>({})
  const [where, setWhere] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const m = useFieldEntry(onDone)
  const list = lists.find((c) => c.id === id)
  const bad = Object.values(a).filter((x) => x.a === 'no').length
  if (q.isFetched && !lists.length) return <Empty icon={ListChecks} title={t('No checklists yet')}>{t('A manager adds them under Settings, Checklists. Ready-made ones are waiting there.')}</Empty>
  const save = async () => {
    const form: Form = [['checklist_id', String(id)], ['answers', JSON.stringify(list!.items.map((q, i) => ({ q, a: a[i].a, note: a[i].note || null })))], ['date', today()]]
    if (where) form.push(['location', where])
    if (files[0]) form.push(['photo', await shrink(files[0]), 'photo.jpg'])
    m.mutate([{ method: 'POST', path: `/projects/${project.id}/checks`, label: `${t(list!.name)}, ${project.name}`, form }])
  }
  return (
    <FormBody onSubmit={save} busy={m.isPending} label={t('Save check')} disabled={!list || list.items.some((_, i) => !a[i])}>
      <Field label={t('Which checklist?')}><select className="field" value={id} onChange={(e) => { setId(+e.target.value); setA({}) }}><option value={0} disabled>{t('Choose')}</option>{lists.map((c) => <option key={c.id} value={c.id}>{t(c.name)}</option>)}</select></Field>
      {list && <>
        <Field label={t('Where?')}><input className="field" maxLength={120} placeholder={t('Second slab, left side')} value={where} onChange={(e) => setWhere(e.target.value)} /></Field>
        <ol className="grid gap-3">{list.items.map((item, i) => (
          <li key={i} className={clsx('rounded-3xl bg-white p-4', a[i]?.a === 'no' && 'bg-badbg!')}>
            <fieldset><legend className="mb-3 font-medium">{i + 1}. {t(item)}</legend>
              <div className="grid grid-cols-3 gap-2">{([['yes', 'Yes'], ['no', 'No'], ['na', 'Does not apply']] as [Answer, string][]).map(([k, label]) => <button key={k} type="button" aria-pressed={a[i]?.a === k} onClick={() => setA({ ...a, [i]: { ...a[i], a: k } })} className={clsx('min-h-12 rounded-2xl border px-2 text-[15px] leading-tight font-medium', a[i]?.a === k ? (k === 'yes' ? 'border-good bg-good text-white' : k === 'no' ? 'border-bad bg-bad text-white' : 'border-ink bg-ink text-white') : 'border-line bg-white')}>{t(label)}</button>)}</div>
              {a[i]?.a === 'no' && <input className="field mt-3 bg-white" aria-label={t('What is wrong?')} placeholder={t('What is wrong?')} maxLength={300} value={a[i].note ?? ''} onChange={(e) => setA({ ...a, [i]: { ...a[i], note: e.target.value } })} />}
            </fieldset>
          </li>))}</ol>
        <PhotoPicker files={files} onChange={(x) => setFiles(x.slice(-1))} />
        {bad > 0 && has('issues') && <p role="status" className="rounded-2xl bg-warnbg px-4 py-3 text-[15px] text-warn">{bad === 1 ? t('1 failed point will be added to Issues.') : t('{0} failed points will be added to Issues.', bad)}</p>}
      </>}
    </FormBody>
  )
}

export function MachineLogForm({ project, onDone }: FormProps) {
  const t = useT()
  const q = useQuery({ queryKey: ['machines'], queryFn: () => get<Machine[]>('/machines') })
  // Machines standing at this site come first. Others can still be picked: they move before anyone updates the list.
  const list = (q.data ?? []).filter((m) => m.is_active).sort((a, b) => Number(b.project_id === project.id) - Number(a.project_id === project.id))
  const [f, set] = useState({ id: 0, quantity: '', diesel: '', note: '', date: today() })
  const m = useFieldEntry(onDone)
  const mac = list.find((x) => x.id === f.id) ?? (list[0]?.project_id === project.id && list[1]?.project_id !== project.id ? list[0] : undefined)
  if (q.isFetched && !list.length) return <Empty icon={Truck} title={t('No machines yet')}>{t('A manager adds machines under Machines.')}</Empty>
  return (
    <FormBody busy={m.isPending} label={t('Save')} disabled={!mac || !(+f.quantity > 0)}
      onSubmit={() => m.mutate([{ method: 'POST', path: `/projects/${project.id}/machine-logs`, label: `${mac!.name}, ${f.quantity} ${t(mac!.unit === 'hour' ? 'hours' : 'days')}`, json: { machine_id: mac!.id, date: f.date, quantity: +f.quantity, diesel: +f.diesel || 0, note: f.note || null } }])}>
      <Field label={t('Machine')}><select className="field" value={mac?.id ?? 0} onChange={(e) => set({ ...f, id: +e.target.value })}><option value={0} disabled>{t('Choose')}</option>{list.map((x) => <option key={x.id} value={x.id}>{x.name}{x.project && x.project_id !== project.id ? ` (${x.project.name})` : ''}</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={mac?.unit === 'day' ? t('Days worked') : t('Hours worked')}><input className="field text-xl font-semibold" type="number" inputMode="decimal" min="0.25" step="0.25" max={mac?.unit === 'day' ? 31 : 24} required value={f.quantity} onChange={(e) => set({ ...f, quantity: e.target.value })} /></Field>
        <Field label={t('Diesel filled (litres)')}><input className="field text-xl font-semibold" type="number" inputMode="decimal" min="0" step="0.01" value={f.diesel} onChange={(e) => set({ ...f, diesel: e.target.value })} /></Field>
      </div>
      <Field label={t('Date')}><input type="date" className="field" max={today()} required value={f.date} onChange={(e) => set({ ...f, date: e.target.value })} /></Field>
      <Field label={t('Note')}><input className="field" maxLength={200} value={f.note} onChange={(e) => set({ ...f, note: e.target.value })} /></Field>
    </FormBody>
  )
}
