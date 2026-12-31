import { useQuery } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ClipboardCheck, Clock, HardHat } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useActions, type Action } from '../forms/actions'
import { ActionSheet, ActionTile } from '../forms/QuickAdd'
import { get } from '../lib/api'
import { useAuth } from '../lib/auth'
import { db } from '../lib/db'
import { day, firstName, today } from '../lib/format'
import { useT } from '../lib/i18n'
import type { Dashboard, Task } from '../lib/types'
import { Card, Empty, Head, Load, Meter } from '../ui/kit'
import { CheckIn } from '../ui/CheckIn'
import { Assistant } from '../ui/Assistant'
import { AlertList } from '../ui/parts'
import { PushNudge } from '../ui/Push'
import { greeting } from './Overview'
import { TaskRow, TaskSheet } from './project/Tasks'

/** The supervisor's whole job on one screen: five big buttons, then today's work. */
export default function Today() {
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => get<Dashboard>('/dashboard') })
  const { user, has } = useAuth()
  const t = useT()
  const actions = useActions()
  // Reports still on this phone. Without this, a supervisor with no signal would think the report was lost and write it again.
  const held = useLiveQuery(() => db.outbox.where('userId').equals(user!.id).filter((o) => o.path.endsWith('/reports') && (o.json as { date: string }).date === today()).toArray(), [user!.id]) ?? []
  const [params, setParams] = useSearchParams()
  const [action, setAction] = useState<Action | null>(null)
  const [task, setTask] = useState<Task | null>(null)
  useEffect(() => { const a = params.get('do') as Action | null; if (a && actions.some((x) => x.id === a)) { setAction(a); setParams({}, { replace: true }) } }, [params])

  return (
    <Load q={q} rows={4}>
      {(d) => {
        const active = d.projects.filter((p) => p.status === 'active')
        const onPhone = active.filter((p) => held.some((o) => o.path === `/projects/${p.id}/reports`))
        const left = active.filter((p) => !d.reported_today.includes(p.id) && !onPhone.includes(p))
        const names = (l: typeof active) => l.map((p) => p.name).join(', ')
        const note = [left.length && `${t('Report not sent yet')}: ${names(left)}.`, onPhone.length && `${t('Waiting to send')}: ${names(onPhone)}.`].filter(Boolean).join(' ') || t('Report sent')
        return (
          <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr] lg:items-start">
            <div className="grid gap-6">
              <h1 className="pt-2 text-[34px] leading-[1.08] font-semibold tracking-tight md:text-5xl">{t(greeting())}, {firstName(user!.name)}.<br /><span className="text-mute">{day(today(), { weekday: 'long', day: 'numeric', month: 'long' })}</span></h1>
              {has('check_in') && !!active.length && <CheckIn projects={active} />}
              <PushNudge />
              <Assistant />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {actions.map((a) => {
                  const report = a.id === 'report'
                  const done = report && !left.length && active.length > 0
                  return <div key={a.id} className={report ? 'col-span-2 grid sm:col-span-3' : 'grid max-sm:last:even:col-span-2'}><ActionTile big={report} icon={done ? (onPhone.length ? Clock : Check) : a.icon} label={t(a.label)} onClick={() => setAction(a.id)} note={report ? note : undefined} /></div>
                })}
              </div>
            </div>
            <div className="grid gap-8 lg:pt-2">
              {has('tasks') && <section>
                <Head title={t('Your work today')} className="mb-3" />
                {d.my_tasks.length ? <ul className="grid gap-2">{d.my_tasks.map((x) => <TaskRow key={x.id} task={x} project onOpen={() => setTask(x)} />)}</ul> : <Card><Empty icon={ClipboardCheck} title={t('Nothing due. Enjoy the quiet.')} /></Card>}
              </section>}
              {!!d.attention.length && <section><Head title={t('Watch out for')} className="mb-3" /><AlertList items={d.attention.slice(0, 5)} /></section>}
              <section>
                <Head title={t('My sites')} className="mb-3" />
                {active.length ? <ul className="grid gap-2">{active.map((p) => <li key={p.id}><Link to={`/projects/${p.id}`} className="block rounded-card bg-white p-5 shadow-card"><span className="mb-3 flex justify-between gap-3"><span><b className="block font-semibold">{p.name}</b><span className="text-[15px] text-mute">{t(p.stage ?? '')}</span></span><span className="text-2xl font-semibold tabular-nums">{p.progress}%</span></span><Meter value={p.progress} plan={p.planned_progress} label={p.name} /></Link></li>)}</ul> : <Card><Empty icon={HardHat} title={t('No site yet')}>{t('Ask your manager to add you to a project.')}</Empty></Card>}
              </section>
            </div>
            <ActionSheet action={action} onClose={() => setAction(null)} />
            <TaskSheet task={task} projectId={task?.project_id ?? 0} onClose={() => setTask(null)} />
          </div>
        )
      }}
    </Load>
  )
}
