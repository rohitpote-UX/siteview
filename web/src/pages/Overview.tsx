import { useQuery } from '@tanstack/react-query'
import { Building2, CircleCheckBig, PhoneCall } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { get } from '../lib/api'
import { useAuth } from '../lib/auth'
import { day, firstName, short } from '../lib/format'
import { rich, useT } from '../lib/i18n'
import type { Dashboard } from '../lib/types'
import { CheckIn } from '../ui/CheckIn'
import { Assistant } from '../ui/Assistant'
import { Button, Card, Count, Empty, Head, Load } from '../ui/kit'
import { AlertList, PhotoStrip, ProjectCard } from '../ui/parts'
import { PushNudge } from '../ui/Push'
import { NewProject } from './Projects'

export const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening' }

export default function Overview() {
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => get<Dashboard>('/dashboard') })
  const { user, can, has } = useAuth()
  const t = useT()
  const go = useNavigate()
  const [all, setAll] = useState(false)
  const [creating, setCreating] = useState(false)
  return (
    <Load q={q} rows={4}>
      {(d) => {
        const n = d.attention.length
        const active = d.projects.filter((p) => p.status !== 'completed')
        if (!d.projects.length) return (
          <div className="mx-auto max-w-xl pt-8">
            <h1 className="mb-6 text-4xl font-semibold tracking-tight">{t('Welcome, {0}.', firstName(user!.name))}</h1>
            <Card className="p-4"><Empty icon={Building2} title={can('project.manage') ? t('Add your first site') : t('No project yet')}>{can('project.manage') ? <><p className="mb-5">{t('Give it a name, dates and a budget. We lay out the stages for you.')}</p><Button tone="brand" onClick={() => setCreating(true)}>{t('Add a project')}</Button></> : t('Your manager has not added you to a project yet.')}</Empty></Card>
            <NewProject open={creating} onClose={() => setCreating(false)} onCreated={(id) => go(`/projects/${id}`)} />
          </div>
        )
        return (
          <div className="grid gap-8">
            <h1 className="max-w-2xl pt-2 text-[34px] leading-[1.08] font-semibold tracking-tight md:text-5xl">{t(greeting())}, {firstName(user!.name)}.<br /><span className="text-mute">{n ? rich(n === 1 ? '{0} needs you today.' : '{0} need you today.', <span className="text-ember">{n} {t(n === 1 ? 'thing' : 'things')}</span>) : t('Everything is on track.')}</span></h1>

            {d.money && (
              <Card className="grid gap-6 bg-linear-to-br from-[#e85207] to-[#b63a00] p-6 text-white md:grid-cols-[1.3fr_2fr] md:p-8">
                <div>
                  <p className="text-[17px]">{d.money.receivable !== undefined ? t('Clients still owe you') : t('You still have to pay')}</p>
                  <p className="text-5xl font-semibold tracking-tight md:text-6xl"><Count value={d.money.receivable ?? d.money.payable} format={short} /></p>
                  <Link to="/finance" className="mt-5 inline-flex h-11 items-center rounded-full bg-white px-5 font-medium text-ember transition hover:bg-peach">{t('Open finance')}</Link>
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-5 self-end border-t border-white/30 pt-5 md:border-t-0 md:border-l md:pt-0 md:pl-8 lg:grid-cols-4">
                  {([d.money.receivable !== undefined && ['You have to pay', d.money.payable], ['Spent so far', d.money.recorded], ['On order', d.money.committed], ['Waiting for approval', d.money.pending]].filter(Boolean) as [string, number][]).map(([k, v]) => <div key={k}><dt className="text-[15px]">{t(k)}</dt><dd className="text-2xl font-semibold tabular-nums">{short(v)}</dd></div>)}
                </dl>
              </Card>
            )}

            <div className="grid items-start gap-8 lg:grid-cols-[1fr_1.35fr]">
              <div className="grid gap-8">{has('check_in') && user!.role === 'manager' && !!active.length && <CheckIn projects={active} />}<PushNudge /><Assistant />{!!d.leads_due && <Link to="/enquiries" className="flex min-h-14 items-center gap-3 rounded-3xl bg-peach px-5 font-medium text-ember"><PhoneCall className="size-5" aria-hidden />{d.leads_due === 1 ? t('1 enquiry to call today') : t('{0} enquiries to call today', d.leads_due)}</Link>}<section>
                <Head title={t('Needs you')} className="mb-3" action={n > 5 && <Button small tone="line" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('Show less') : t('Show all {0}', n)}</Button>} />
                {n ? <AlertList items={all ? d.attention : d.attention.slice(0, 5)} /> : <Card><Empty icon={CircleCheckBig} title={t('Nothing is waiting')}>{t('Late tasks, bills to approve and low stock will show up here.')}</Empty></Card>}
              </section></div>
              <section>
                <Head title={t('Your sites')} className="mb-3" action={<span className="text-[15px] text-mute">{d.workers_today} {t('workers today')}</span>} />
                <div className="no-bar -mx-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pb-4 md:mx-0 md:grid md:grid-cols-2 md:px-0">{active.map((p) => <ProjectCard key={p.id} p={p} className="w-[84vw] max-w-sm shrink-0 snap-start md:w-auto" />)}</div>
              </section>
            </div>

            {!!d.recent_photos.length && <section><Head title={t('Fresh from site')} className="mb-3" /><PhotoStrip photos={d.recent_photos} label={(p) => `${p.project?.name}, ${day(p.taken_on)}`} /></section>}

            {!!d.recent_reports.length && (
              <section>
                <Head title={t('Latest daily reports')} className="mb-3" />
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {d.recent_reports.map((r) => <Link key={r.id} to={`/projects/${r.project_id}/reports`} className="rounded-card bg-white p-5 shadow-card transition hover:shadow-lift"><p className="flex justify-between gap-2 text-[15px]"><b className="truncate font-semibold">{r.project?.name}</b><span className="shrink-0 text-mute">{day(r.date)}</span></p><p className="mt-2 line-clamp-3">{r.work_done}</p>{r.blockers && <p className="mt-2 text-[15px] text-bad">{r.blockers}</p>}<p className="mt-3 text-sm text-mute">{r.user?.name}</p></Link>)}
                </div>
              </section>
            )}
          </div>
        )
      }}
    </Load>
  )
}
