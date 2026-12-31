import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { Minus, Plus, Search, UserPlus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { get, send } from '../lib/api'
import { day as dayText, today, toPaise } from '../lib/format'
import { t, useT } from '../lib/i18n'
import { useSuggest } from '../lib/suggest'
import type { Worker } from '../lib/types'
import { FillButton } from '../ui/Chips'
import { Avatar, Button, Field, Tabs, useToast } from '../ui/kit'
import { FormBody, useFieldEntry, type FormProps } from './forms'

export const SKILLS = ['Mason', 'Helper', 'Carpenter', 'Bar bender', 'Electrician', 'Plumber', 'Painter']
type Mark = 'present' | 'half' | 'absent'
interface Muster { attendance: { worker_id: number; status: Mark; overtime_hours: number }[]; headcounts: { skill: string; count: number }[]; elsewhere: Record<string, number>; regulars: number[] }

const Step = ({ value, onChange, label, step = 1, max }: { value: number; onChange: (n: number) => void; label: string; step?: number; max: number }) => (
  <div className="flex items-center gap-1" role="group" aria-label={label}>
    <button type="button" aria-label={t('Less {0}', label)} disabled={value <= 0} onClick={() => onChange(Math.max(0, value - step))} className="grid size-11 place-items-center rounded-full border border-line bg-white disabled:opacity-40"><Minus className="size-4" /></button>
    <output className="w-9 text-center text-lg font-semibold tabular-nums">{value}</output>
    <button type="button" aria-label={t('More {0}', label)} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))} className="grid size-11 place-items-center rounded-full border border-line bg-white disabled:opacity-40"><Plus className="size-4" /></button>
  </div>
)

export function AttendanceForm({ project, onDone, start }: FormProps) {
  const t = useT()
  const [date, setDate] = useState(today())
  const [tab, setTab] = useState<'names' | 'count'>(start?.heads ? 'count' : 'names')
  const [marks, setMarks] = useState<Record<number, { status: Mark; ot: number }>>({})
  const [heads, setHeads] = useState<Record<string, number>>(start?.heads ?? {})
  const [find, setFind] = useState('')
  const [adding, setAdding] = useState(false)
  const workers = useQuery({ queryKey: ['workers'], queryFn: () => get<Worker[]>('/workers') })
  const day = useQuery({ queryKey: ['project', project.id, 'labour', date], queryFn: () => get<Muster>(`/projects/${project.id}/labour?date=${date}`) })
  const [loadedFor, setLoadedFor] = useState('')
  const m = useFieldEntry(onDone)

  useEffect(() => {
    if (!day.data || loadedFor === date) return
    const { attendance, headcounts } = day.data
    // Anything tapped while this was loading wins over what was saved earlier.
    setMarks((s) => ({ ...Object.fromEntries(attendance.map((a) => [a.worker_id, { status: a.status, ot: +a.overtime_hours }])), ...s }))
    setHeads((s) => ({ ...Object.fromEntries(headcounts.map((h) => [h.skill, h.count])), ...s }))
    setLoadedFor(date)
  }, [day.data, date, loadedFor])

  const here = new Set(day.data?.regulars)
  const list = (workers.data ?? []).filter((w) => w.name.toLowerCase().includes(find.toLowerCase())).sort((a, b) => +here.has(b.id) - +here.has(a.id))
  const away = (w: Worker) => day.data?.elsewhere[w.id] ?? 0
  // The last working day, minus anyone already full-time at another site today.
  const last = useSuggest(project.id)?.attendance
  const again = last && date === today() && day.data && workers.data ? {
    people: workers.data.filter((w) => last.workers.includes(w.id) && !away(w) && !marks[w.id]), heads: last.headcounts.filter((h) => heads[h.skill] === undefined),
  } : null
  const more = again ? again.people.length + again.heads.reduce((n, h) => n + h.count, 0) : 0
  const repeat = () => {
    setMarks((s) => ({ ...Object.fromEntries(again!.people.map((w) => [w.id, { status: 'present' as const, ot: 0 }])), ...s }))
    setHeads((s) => ({ ...Object.fromEntries(again!.heads.map((h) => [h.skill, h.count])), ...s }))
    if (!again!.people.length && again!.heads.length) setTab('count')
  }
  const filled = useRef(false)
  useEffect(() => { if (start?.fill && again && loadedFor === date && !filled.current) { filled.current = true; repeat() } })
  const crew = list.filter((w) => here.has(w.id) && !away(w))
  const count = Object.values(marks).filter((x) => x.status !== 'absent').length + Object.values(heads).reduce((a, b) => a + b, 0)
  const set = (id: number, status: Mark) => setMarks((s) => ({ ...s, [id]: { status, ot: status === 'absent' ? 0 : (s[id]?.ot ?? 0) } }))
  const save = () => m.mutate([{
    method: 'POST', path: `/projects/${project.id}/attendance`, label: t('Attendance, {0} ({1})', project.name, count),
    json: { date, entries: Object.entries(marks).map(([id, x]) => ({ worker_id: +id, status: x.status, overtime_hours: x.ot })), headcounts: Object.entries(heads).map(([skill, c]) => ({ skill, count: c })) },
  }])

  if (adding) return <AddWorker onDone={() => setAdding(false)} />
  return (
    <FormBody onSubmit={save} busy={m.isPending} label={`${t('Save attendance')} (${count})`} disabled={!Object.keys(marks).length && !Object.keys(heads).length}>
      <Field label={t('Date')}><input type="date" className="field" max={today()} value={date} onChange={(e) => { if (e.target.value) { setDate(e.target.value); setMarks({}); setHeads({}); setLoadedFor('') } }} /></Field>
      {more > 0 && loadedFor === date && <FillButton title={t('Same as {0}', dayText(last!.date))} note={t('{0} people. Then change anyone who is away.', more)} onClick={repeat} />}
      <Tabs value={tab} onChange={setTab} items={[{ id: 'names', label: t('By name') }, { id: 'count', label: t('Without names') }]} />
      {tab === 'names' ? (
        <div className="grid gap-3">
          <div className="flex gap-2">
            <span className="relative flex-1"><Search className="absolute top-1/2 left-4 size-5 -translate-y-1/2 text-mute" aria-hidden /><input type="search" aria-label={t('Find a worker')} placeholder={t('Find a worker')} className="field pl-12" value={find} onChange={(e) => setFind(e.target.value)} /></span>
            <Button tone="line" aria-label={t('Add worker')} icon={UserPlus} onClick={() => setAdding(true)} />
          </div>
          {!!crew.length && <Button small tone="soft" onClick={() => setMarks((s) => ({ ...s, ...Object.fromEntries(crew.map((w) => [w.id, { status: 'present' as const, ot: s[w.id]?.ot ?? 0 }])) }))}>{t('All present')} ({crew.length})</Button>}
          <ul className="grid gap-2.5">
            {list.map((w) => {
              const x = marks[w.id]
              return (
                <li key={w.id} className="rounded-3xl bg-white p-3">
                  <div className="flex items-center gap-3"><Avatar name={w.name} /><div className="min-w-0 flex-1"><p className="truncate font-medium">{w.name}</p><p className="text-sm text-mute">{t(w.skill)}{away(w) > 0 && <span className="font-medium text-warn">, {t('At another site')}</span>}</p></div>
                    {x && x.status !== 'absent' && <div className="text-right"><span className="block text-xs text-mute">{t('Overtime')}</span><Step label={t('Overtime')} value={x.ot} max={12} onChange={(n) => setMarks((s) => ({ ...s, [w.id]: { ...s[w.id], ot: n } }))} /></div>}
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-1.5" role="group" aria-label={w.name}>
                    {([['present', 'Present', 'bg-good text-white'], ['half', 'Half day', 'bg-amber text-ink'], ['absent', 'Absent', 'bg-bad text-white']] as const).map(([id, label, on]) => (
                      <button key={id} type="button" aria-pressed={x?.status === id} disabled={(id === 'present' && away(w) > 0) || (id === 'half' && away(w) > 0.5)} onClick={() => set(w.id, id)}
                        className={clsx('h-11 rounded-full text-[15px] font-medium transition active:scale-95 disabled:opacity-35', x?.status === id ? on : 'bg-sunk text-mute')}>{t(label)}</button>
                    ))}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ) : (
        <div>
          <p className="mb-3 text-[15px] text-mute">{t('Just count people by trade. Their contractor bills you.')}</p>
          <ul className="grid gap-2">{SKILLS.map((s) => <li key={s} className="flex items-center justify-between rounded-3xl bg-white py-2.5 pr-3 pl-5 font-medium">{t(s)}<Step label={t(s)} value={heads[s] ?? 0} max={500} onChange={(n) => setHeads((h) => ({ ...h, [s]: n }))} /></li>)}</ul>
        </div>
      )}
    </FormBody>
  )
}

export function AddWorker({ onDone }: { onDone: () => void }) {
  const t = useT()
  const toast = useToast()
  const qc = useQueryClient()
  const [f, set] = useState({ name: '', skill: 'Mason', phone: '', wage: '' })
  const m = useMutation({
    mutationFn: () => send('POST', '/workers', { name: f.name, skill: f.skill, phone: f.phone || null, daily_wage: toPaise(f.wage || 0) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['workers'] }); toast(t('{0} added', f.name)); onDone() }, onError: (e) => toast(e.message, 'bad'),
  })
  return (
    <FormBody onSubmit={() => m.mutate()} busy={m.isPending} label={t('Add worker')} disabled={!f.name.trim() || f.wage === ''}>
      <p className="text-[15px] text-mute">{t('Add each person once. They can then be marked at any of your sites.')}</p>
      <Field label={t('Name')}><input className="field" required autoFocus value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} /></Field>
      <Field label={t('Trade')}><select className="field" value={f.skill} onChange={(e) => set({ ...f, skill: e.target.value })}>{SKILLS.map((s) => <option key={s} value={s}>{t(s)}</option>)}</select></Field>
      <Field label={t('Daily wage in rupees')}><input className="field" type="number" inputMode="numeric" min="0" required value={f.wage} onChange={(e) => set({ ...f, wage: e.target.value })} /></Field>
      <Field label={t('Phone, if they have one')}><input className="field" type="tel" value={f.phone} onChange={(e) => set({ ...f, phone: e.target.value })} /></Field>
      <Button tone="line" onClick={onDone}>{t('Cancel')}</Button>
    </FormBody>
  )
}
