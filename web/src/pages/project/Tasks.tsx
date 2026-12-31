import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { CalendarClock, ClipboardCheck, Lock, MapPin, Plus, SendHorizontal } from 'lucide-react'
import { useState } from 'react'
import { FormBody, useFieldEntry } from '../../forms/forms'
import { get, send } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { day, daysUntil, time, today } from '../../lib/format'
import { t, useT } from '../../lib/i18n'
import { useSuggest } from '../../lib/suggest'
import type { ProjectDetail, Task } from '../../lib/types'
import { Chips } from '../../ui/Chips'
import { Avatar, Button, Card, Choice, Empty, Field, Load, Sheet, Status, Tabs, useToast } from '../../ui/kit'

const closed = (x: Task) => ['done', 'verified'].includes(x.status)

export function TaskRow({ task: x, onOpen, project }: { task: Task; onOpen: () => void; project?: boolean }) {
  const t = useT()
  const late = !closed(x) && x.due_date && daysUntil(x.due_date) < 0
  return (
    <li><button type="button" onClick={onOpen} className="w-full rounded-3xl bg-white p-4 text-left shadow-card transition hover:shadow-lift active:scale-[0.99]">
      <span className="flex items-start justify-between gap-3"><span className="min-w-0"><b className="block font-semibold">{x.title}</b><span className="text-[15px] text-mute">{[project && x.project?.name, x.location, x.stage && t(x.stage.name)].filter(Boolean).join(', ')}</span></span>{x.assignee && !project && <Avatar name={x.assignee.name} className="size-9! text-xs!" />}</span>
      <span className="mt-3 flex flex-wrap items-center gap-2"><Status s={x.status} />{x.priority === 'high' && !closed(x) && <span className="rounded-full bg-ink px-2.5 py-1 text-[13px] font-medium text-white">{t('High priority')}</span>}{x.due_date && <span className={clsx('ml-auto flex items-center gap-1.5 text-[15px]', late ? 'font-medium text-bad' : 'text-mute')}><CalendarClock className="size-4" aria-hidden />{x.due_date === today() ? t('Today') : day(x.due_date)}{late && t(', {0}d late', -daysUntil(x.due_date))}</span>}</span>
    </button></li>
  )
}

export function Tasks({ p }: { p: ProjectDetail }) {
  const { can, user } = useAuth()
  const [tab, setTab] = useState<'open' | 'mine' | 'check' | 'done'>('open')
  const [openId, setOpenId] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const q = useQuery({ queryKey: ['project', p.id, 'tasks'], queryFn: () => get<Task[]>(`/projects/${p.id}/tasks`) })
  return (
    <Load q={q}>
      {(all) => {
        const sets = { open: all.filter((x) => !closed(x)), mine: all.filter((x) => !closed(x) && x.assignee_id === user!.id), check: all.filter((x) => x.status === 'done'), done: all.filter((x) => x.status === 'verified') }
        return (
          <div className="grid gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Tabs value={tab} onChange={setTab} className="max-w-full" items={[{ id: 'open', label: t('Open'), count: sets.open.length }, { id: 'mine', label: t('Mine'), count: sets.mine.length }, { id: 'check', label: t('To verify'), count: sets.check.length }, { id: 'done', label: t('Verified'), count: sets.done.length }]} />
              {can('task.manage') && <Button icon={Plus} onClick={() => setAdding(true)}>{t('New task')}</Button>}
            </div>
            {sets[tab].length ? <ul className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">{sets[tab].map((x) => <TaskRow key={x.id} task={x} onOpen={() => setOpenId(x.id)} />)}</ul> : <Card><Empty icon={ClipboardCheck} title={t('Nothing here')}>{tab === 'open' ? t('Every piece of work needs a name on it and a date. Add the first one.') : t('Tasks move here as work gets done.')}</Empty></Card>}
            <TaskSheet task={all.find((x) => x.id === openId) ?? null} projectId={p.id} onClose={() => setOpenId(null)} />
            <Sheet open={adding} onClose={() => setAdding(false)} title={t('New task')}><NewTask p={p} tasks={sets.open} onDone={() => setAdding(false)} /></Sheet>
          </div>
        )
      }}
    </Load>
  )
}

function NewTask({ p, tasks, onDone }: { p: ProjectDetail; tasks: Task[]; onDone: () => void }) {
  const t = useT()
  const [f, set] = useState({ title: '', description: '', location: '', stage_id: p.stages.find((s) => s.progress < 100)?.id ?? 0, assignee_id: 0, depends_on_id: 0, priority: 'normal', due_date: today(3) })
  const m = useFieldEntry(onDone)
  const s = useSuggest(p.id)?.tasks
  const [picked, setPicked] = useState<string[]>([])
  const [who, setWho] = useState<number | null>(null) // null: whoever we suggest for each
  const ideas = (s?.ideas ?? []).filter((x) => !s!.used.includes(x.title) && !s!.used.includes(t(x.title)))
  const team = p.members.filter((x) => x.role !== 'client')
  if (picked.length) {
    // One after another, in the order they were tapped.
    let at = 0
    const rows = picked.map((k) => { const x = ideas.find((i) => i.title === k)!; at += x.days; return { title: t(x.title), stage_id: x.stage_id, assignee_id: who === null ? x.assignee_id : who || null, due_date: today(at), priority: 'normal' } })
    return (
      <FormBody busy={m.isPending} label={rows.length === 1 ? t('Add 1 task') : t('Add {0} tasks', rows.length)} onSubmit={() => m.mutate(rows.map((r) => ({ method: 'POST' as const, path: `/projects/${p.id}/tasks`, label: t('Task: {0}', r.title), json: r })))}>
        <Chips label={t('Tap all that you need')} items={ideas.map((x) => ({ key: x.title, text: t(x.title), on: picked.includes(x.title) }))} onPick={(k) => setPicked(picked.includes(k) ? picked.filter((x) => x !== k) : [...picked, k])} />
        <Field label={t('Who will do it?')}><select className="field" value={who ?? ''} onChange={(e) => setWho(e.target.value === '' ? null : +e.target.value)}><option value="">{t('Same people as before')}</option><option value={0}>{t('Decide later')}</option>{team.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        <ol className="divide-y divide-line rounded-card bg-white px-5">{rows.map((r) => <li key={r.title} className="flex justify-between gap-3 py-3"><span><b className="block font-medium">{r.title}</b><span className="text-[15px] text-mute">{team.find((x) => x.id === r.assignee_id)?.name ?? t('Decide later')}</span></span><span className="shrink-0 text-[15px] text-mute">{t('Finish by {0}', day(r.due_date))}</span></li>)}</ol>
      </FormBody>
    )
  }
  return (
    <FormBody busy={m.isPending} label={t('Create task')} disabled={!f.title.trim()} onSubmit={() => m.mutate([{ method: 'POST', path: `/projects/${p.id}/tasks`, label: t('Task: {0}', f.title), json: { ...f, stage_id: f.stage_id || null, assignee_id: f.assignee_id || null, depends_on_id: f.depends_on_id || null, due_date: f.due_date || null } }])}>
      <Chips label={t('Usual work at this stage. Tap all that you need.')} items={ideas.map((x) => ({ key: x.title, text: t(x.title) }))} onPick={(k) => setPicked([k])} />
      <Field label={t('What needs doing?')}><input className="field" required maxLength={160} value={f.title} onChange={(e) => set({ ...f, title: e.target.value })} /></Field>
      <Field label={t('Who will do it?')}><select className="field" value={f.assignee_id} onChange={(e) => set({ ...f, assignee_id: +e.target.value })}><option value={0}>{t('Decide later')}</option>{p.members.filter((x) => x.role !== 'client').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
      <Field label={t('Finish by')}><input type="date" className="field" value={f.due_date} onChange={(e) => set({ ...f, due_date: e.target.value })} /></Field>
      <Field label={t('Where on site?')}><input className="field" placeholder={t('First floor, east side')} value={f.location} onChange={(e) => set({ ...f, location: e.target.value })} /></Field>
      <Field label={t('Stage')}><select className="field" value={f.stage_id} onChange={(e) => set({ ...f, stage_id: +e.target.value })}><option value={0}>{t('None')}</option>{p.stages.map((s) => <option key={s.id} value={s.id}>{t(s.name)}</option>)}</select></Field>
      {!!tasks.length && <Field label={t('Can it start only after another task?')}><select className="field" value={f.depends_on_id} onChange={(e) => set({ ...f, depends_on_id: +e.target.value })}><option value={0}>{t('No, it can start any time')}</option>{tasks.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></Field>}
      <Choice label={t('Priority')} value={f.priority} onChange={(v) => set({ ...f, priority: v })} items={[{ id: 'low', label: t('Low') }, { id: 'normal', label: t('Normal') }, { id: 'high', label: t('High') }]} />
      <Field label={t('Instructions')}><textarea className="field h-auto py-3" rows={3} value={f.description} onChange={(e) => set({ ...f, description: e.target.value })} /></Field>
    </FormBody>
  )
}

export function TaskSheet({ task, projectId, onClose }: { task: Task | null; projectId: number; onClose: () => void }) {
  return <Sheet open={!!task} onClose={onClose} title={task?.title ?? ''}>{task && <TaskBody key={task.id} x={task} pid={projectId} onClose={onClose} />}</Sheet>
}
function TaskBody({ x, pid, onClose }: { x: Task; pid: number; onClose: () => void }) {
  const t = useT()
  const { user, can } = useAuth()
  const toast = useToast()
  const [body, setBody] = useState('')
  const m = useFieldEntry(onClose)
  const say = useMutation({ mutationFn: () => send('POST', `/projects/${pid}/tasks/${x.id}/comments`, { body }), onSuccess: () => { setBody(''); toast(t('Comment added')) }, onError: (e) => toast(e.message, 'bad') })
  const mine = can('task.manage') || x.assignee_id === user!.id
  const waiting = x.depends_on && !['done', 'verified'].includes(x.depends_on.status)
  const move = (status: string, label: string, tone: 'brand' | 'line' = 'line') => <Button key={status} tone={tone} busy={m.isPending} className="w-full" onClick={() => m.mutate([{ method: 'PATCH', path: `/projects/${pid}/tasks/${x.id}`, label: `${x.title}: ${t(label)}`, json: { status } }])}>{t(label)}</Button>
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-2"><Status s={x.status} />{x.due_date && <span className="text-[15px] text-mute">{t('Due')} {day(x.due_date)}</span>}</div>
      {x.location && <p className="flex items-center gap-2"><MapPin className="size-5 text-mute" aria-hidden />{x.location}</p>}
      {x.assignee && <p className="flex items-center gap-3"><Avatar name={x.assignee.name} />{x.assignee.name}</p>}
      {x.description && <p>{x.description}</p>}
      {waiting && <p className="flex gap-2 rounded-2xl bg-warnbg px-4 py-3 text-warn"><Lock className="mt-0.5 size-5 shrink-0" aria-hidden />{t('Starts after "{0}" is done.', x.depends_on!.title)}</p>}
      {mine && x.status !== 'verified' && (
        <div className="grid gap-2">
          {x.status === 'todo' && !waiting && move('in_progress', 'Start work', 'brand')}
          {!['done', 'todo'].includes(x.status) && !waiting && move('done', 'Mark as done', 'brand')}
          {x.status === 'done' && can('task.verify') && move('verified', 'Checked, looks good', 'brand')}
          {x.status === 'done' && move('in_progress', 'Not finished, reopen')}
          {x.status === 'in_progress' && <div className="grid grid-cols-2 gap-2">{move('waiting_material', t('Waiting for material'))}{move('blocked', t('Blocked'))}</div>}
          {['waiting_material', 'blocked', 'waiting_approval'].includes(x.status) && move('in_progress', 'Work is moving again')}
        </div>
      )}
      <section>
        <h3 className="mb-3 font-semibold">{t('Comments')}</h3>
        <ul className="grid gap-3">{(x.comments ?? []).map((c) => <li key={c.id} className="rounded-3xl bg-white p-4"><p className="text-sm text-mute">{c.user.name}, {day(c.created_at)} {time(c.created_at)}</p><p>{c.body}</p></li>)}</ul>
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (body.trim()) say.mutate() }}><input className="field" aria-label={t('Write a comment')} placeholder={t('Write a comment')} value={body} onChange={(e) => setBody(e.target.value)} /><Button type="submit" busy={say.isPending} icon={SendHorizontal} aria-label={t('Send comment')} /></form>
      </section>
    </div>
  )
}
