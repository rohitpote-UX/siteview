import { useMutation } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { send } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { day, longDay, today } from '../../lib/format'
import { t, useT } from '../../lib/i18n'
import type { ProjectDetail, Stage } from '../../lib/types'
import { Building } from '../../ui/Building'
import { BudgetBlocks } from '../../ui/Charts'
import { Button, Card, Count, Head, Meter, Sheet, useToast } from '../../ui/kit'
import { AlertList, finish, pace, PhotoStrip } from '../../ui/parts'

export function OverviewTab({ p }: { p: ProjectDetail }) {
  const { can, has } = useAuth()
  const t = useT()
  const tiles = ([['tasks_open', 'Open tasks', 'tasks'], ['tasks_late', 'Late', 'tasks'], ['issues_open', 'Issues', 'issues'], ['workers_today', 'Workers', 'labour']] as const).filter(([, , f]) => has(f))
  const [stage, setStage] = useState<Stage | null>(null)
  const s = pace(p)
  return (
    <div className="grid gap-5 lg:grid-cols-2 lg:grid-rows-[auto_1fr]">
      <Card className="relative overflow-hidden bg-linear-to-b from-[#ffdfc9] to-white lg:row-span-2">
        <div className="p-6 pb-0">
          <p className="text-[17px]">{t(p.stage ?? '')}</p>
          <p className="text-7xl font-semibold tracking-tighter"><Count value={p.progress} /><span className="text-4xl">%</span></p>
          <p className={clsx('font-medium', s?.cls)}>{s?.text}</p>
        </div>
        <Building floors={p.floors} progress={p.progress} className="mx-auto -mt-9 h-72 w-full md:h-96" />
        <div className="px-6 pb-6"><Meter value={p.progress} plan={p.planned_progress} /><div className="mt-3 flex justify-between text-[15px] text-mute"><span>{day(p.start_date)}</span><span className="font-medium text-ink">{finish(p)}</span><span>{longDay(p.due_date)}</span></div></div>
      </Card>

      {!!tiles.length && <Card className="grid auto-cols-fr grid-flow-col items-center divide-x divide-line p-2">
        {tiles.map(([k, label, to]) => {
          const body = <><span className={clsx('block text-3xl font-semibold tabular-nums', k === 'tasks_late' && p.counts[k] > 0 && 'text-bad')}>{p.counts[k]}</span><span className="text-sm text-mute">{t(label)}</span></>
          return to === 'labour' && !can('labour.mark', 'labour.wages') ? <div key={k} className="py-4 text-center">{body}</div> : <Link key={k} to={`/projects/${p.id}/${to}`} className="rounded-2xl py-4 text-center transition hover:bg-sunk">{body}</Link>
        })}
      </Card>}
      {p.money && <Card className="p-6"><Head title={t('Budget')} className="mb-3" action={<Link to={`/projects/${p.id}/money`} aria-label={t('Open money')} className="grid size-11 place-items-center rounded-full border border-line"><ArrowRight className="size-5" /></Link>} /><BudgetBlocks m={p.money} /></Card>}

      {!!p.attention.length && <section className="lg:col-span-2"><Head title={t('Needs attention')} className="mb-2" /><AlertList items={p.attention} showProject={false} /></section>}

      <Card className="p-6 lg:col-span-2">
        <Head title={t('Every stage')} className="mb-3" />
        <ul className="grid gap-x-10 gap-y-1 md:grid-cols-2">
          {p.stages.map((x) => {
            const late = x.progress < 100 && x.planned_end < today()
            const row = <><span className="mb-2 flex items-baseline justify-between gap-3"><span className="font-medium">{t(x.name)}</span><span className="text-[15px] tabular-nums"><span className={clsx('mr-2 text-sm', late ? 'text-bad' : 'text-mute')}>{x.progress === 100 ? t('Finished') : t(late ? 'was due {0}' : 'by {0}', day(x.planned_end))}</span><b className="font-semibold">{x.progress}%</b></span></span><Meter value={x.progress} className="h-2" label={t(x.name)} /></>
            return <li key={x.id}>{can('project.manage', 'task.verify') ? <button type="button" onClick={() => setStage(x)} className="-mx-3 w-[calc(100%+1.5rem)] rounded-2xl p-3 text-left transition hover:bg-sunk">{row}</button> : <div className="py-3">{row}</div>}</li>
          })}
        </ul>
      </Card>

      {!!p.photos.length && <section className="min-w-0 lg:col-span-2"><Head title={t('Photos')} className="mb-2" action={<Link to={`/projects/${p.id}/photos`} className="flex h-11 items-center font-medium text-ember">{t('See all')}</Link>} /><PhotoStrip photos={p.photos} label={(x) => day(x.taken_on)} /></section>}
      <StageSheet stage={stage} pid={p.id} onClose={() => setStage(null)} />
    </div>
  )
}

function StageSheet({ stage, pid, onClose }: { stage: Stage | null; pid: number; onClose: () => void }) {
  return <Sheet open={!!stage} onClose={onClose} title={t(stage?.name ?? '')}>{stage && <StageForm key={stage.id} stage={stage} pid={pid} onClose={onClose} />}</Sheet>
}
function StageForm({ stage, pid, onClose }: { stage: Stage; pid: number; onClose: () => void }) {
  const toast = useToast()
  const [v, setV] = useState(stage.progress)
  const [from, setFrom] = useState(stage.planned_start)
  const [to, setTo] = useState(stage.planned_end)
  const m = useMutation({ mutationFn: () => send('PATCH', `/projects/${pid}/stages/${stage.id}`, { progress: v, planned_start: from, planned_end: to }), onSuccess: () => { toast(t('Stage updated')); onClose() }, onError: (e) => toast(e.message, 'bad') })
  return (
    <div className="grid gap-6">
      <div><p className="text-center text-6xl font-semibold tabular-nums">{v}%</p><input type="range" min="0" max="100" step="5" value={v} onChange={(e) => setV(+e.target.value)} aria-label={t('Stage progress')} className="mt-4 h-11 w-full accent-[#d94800]" /></div>
      <p className="text-[15px] text-mute">{t('This stage is {0}% of the whole job. Your client sees the change only when you publish an update.', stage.weight)}</p>
      <div className="grid grid-cols-2 gap-3"><label className="text-[15px] font-medium">{t('Planned start')}<input type="date" className="field mt-2 px-3" value={from} onChange={(e) => setFrom(e.target.value)} /></label><label className="text-[15px] font-medium">{t('Planned finish')}<input type="date" className="field mt-2 px-3" min={from} value={to} onChange={(e) => setTo(e.target.value)} /></label></div>
      <Button tone="brand" busy={m.isPending} disabled={to < from} onClick={() => m.mutate()}>{t('Save')}</Button>
    </div>
  )
}
