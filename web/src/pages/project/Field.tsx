import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { Camera, ClipboardList, Eye, EyeOff, MapPin, Plus, ShieldCheck, Trash2, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { type Action } from '../../forms/actions'
import { Who } from '../../forms/more'
import { ActionSheet } from '../../forms/QuickAdd'
import { get, send } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { day, daysUntil } from '../../lib/format'
import { say, t, useT } from '../../lib/i18n'
import type { Issue, Photo, ProjectDetail, Report } from '../../lib/types'
import { Button, Card, Empty, Field, IconButton, Load, Sheet, Status, Tabs, useToast } from '../../ui/kit'
import { PhotoStrip, Viewer } from '../../ui/parts'

function Add({ action, label, p, need }: { action: Action; label: string; p: ProjectDetail; need: string }) {
  const { can } = useAuth()
  const [open, setOpen] = useState(false)
  if (!can(need)) return null
  return <><Button icon={Plus} onClick={() => setOpen(true)}>{label}</Button><ActionSheet action={open ? action : null} projectId={p.id} onClose={() => setOpen(false)} /></>
}

export function Reports({ p }: { p: ProjectDetail }) {
  const t = useT()
  const q = useQuery({ queryKey: ['project', p.id, 'reports'], queryFn: () => get<Report[]>(`/projects/${p.id}/reports`) })
  return (
    <div className="grid max-w-3xl gap-4">
      <div className="flex justify-end"><Add action="report" label={t('Daily report')} p={p} need="report.submit" /></div>
      <Load q={q}>{(list) => list.length ? (
        <ol className="relative grid gap-5 before:absolute before:inset-y-3 before:left-[21px] before:w-0.5 before:bg-[#e6dacf]">
          {list.map((r) => (
            <li key={r.id} className="relative grid grid-cols-[44px_1fr] gap-3">
              <span className="z-10 grid size-11 place-content-center rounded-full bg-ink text-center text-white"><b className="text-base leading-none">{day(r.date, { day: 'numeric' })}</b><span className="text-[11px] leading-tight">{day(r.date, { month: 'short' })}</span></span>
              <Card className="p-5">
                <p className="text-lg leading-snug font-medium">{r.work_done}</p>
                <dl className="mt-3 grid gap-2 text-[15px]">
                  {r.work_ongoing && <div><dt className="text-mute">{t('Still going on')}</dt><dd>{r.work_ongoing}</dd></div>}
                  {r.blockers && <div className="rounded-2xl bg-badbg px-3.5 py-2.5 text-bad"><dt className="font-medium">{t('Holding up work')}</dt><dd>{r.blockers}</dd></div>}
                  {r.safety_incident && <div className="rounded-2xl bg-badbg px-3.5 py-2.5 font-medium text-bad">{t('Safety incident reported')}</div>}
                  {r.next_plan && <div><dt className="text-mute">{t('Next')}</dt><dd>{r.next_plan}</dd></div>}
                </dl>
                {!!r.photos?.length && <div className="mt-4"><PhotoStrip photos={r.photos} label={(x) => x.caption ?? ''} /></div>}
                <p className="mt-4 text-sm text-mute">{r.user?.name}{r.weather && `, ${t(r.weather[0].toUpperCase() + r.weather.slice(1)).toLowerCase()}`}</p>
              </Card>
            </li>
          ))}
        </ol>
      ) : <Card><Empty icon={ClipboardList} title={t('No reports yet')}>{t('A daily report takes a minute: say what was finished and add a photo.')}</Empty></Card>}</Load>
    </div>
  )
}

export function Photos({ p }: { p: ProjectDetail }) {
  const { can, user } = useAuth()
  const t = useT()
  const toast = useToast()
  const [bin, setBin] = useState<'all' | 'bin'>('all')
  const [open, setOpen] = useState<Photo | null>(null)
  const q = useQuery({ queryKey: ['project', p.id, 'photos', bin], queryFn: () => get<Photo[]>(`/projects/${p.id}/photos${bin === 'bin' ? '?deleted=1' : ''}`) })
  const act = useMutation({ mutationFn: ([method, path, body]: [string, string, object?]) => send(method, `/projects/${p.id}/photos/${path}`, body), onError: (e) => toast(e.message, 'bad') })
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap justify-between gap-3"><Tabs value={bin} onChange={setBin} items={[{ id: 'all', label: t('All photos') }, { id: 'bin', label: t('Bin') }]} /><Add action="photos" label={t('Add photos')} p={p} need="report.submit" /></div>
      <Load q={q}>{(list) => list.length ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {list.map((x) => (
            <figure key={x.id} className="overflow-hidden rounded-card bg-white shadow-card">
              <button type="button" onClick={() => setOpen(x)} className="block w-full"><img src={x.url} alt={x.caption ?? t('Site on {0}', day(x.taken_on))} loading="lazy" className="aspect-square w-full object-cover" /></button>
              <figcaption className="flex items-center gap-1 p-2 pl-4"><span className="min-w-0 flex-1 text-sm"><span className="block truncate font-medium">{x.caption ?? t('Site photo')}</span><span className="text-mute">{day(x.taken_on)}</span></span>
                {bin === 'bin' ? <IconButton icon={Undo2} label={t('Put back')} onClick={() => act.mutate(['POST', `${x.id}/restore`])} /> : <>
                  {can('portal.manage') && <IconButton icon={x.shared ? Eye : EyeOff} label={x.shared ? t('Client can see this. Hide it') : t('Hidden from client. Share it')} className={x.shared ? 'border-0 bg-goodbg! text-good' : 'border-0'} onClick={() => act.mutate(['PATCH', String(x.id), { shared: !x.shared }], { onSuccess: () => toast(x.shared ? t('Hidden from the client') : t('The client can see this photo')) })} />}
                  {(can('project.manage') || x.user_id === user!.id) && can('report.submit') && <IconButton icon={Trash2} label={t('Move to bin')} className="border-0" onClick={() => act.mutate(['DELETE', String(x.id)], { onSuccess: () => toast(t('Moved to the bin')) })} />}</>}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : <Card><Empty icon={Camera} title={bin === 'bin' ? t('The bin is empty') : t('No photos yet')}>{bin === 'bin' ? t('Deleted photos wait here, so a mistake can be undone.') : t('Take one from the site today. They stay sorted by date.')}</Empty></Card>}</Load>
      <Viewer photo={open} onClose={() => setOpen(null)} text={open ? day(open.taken_on) : ''} />
    </div>
  )
}

export function Issues({ p }: { p: ProjectDetail }) {
  const t = useT()
  const q = useQuery({ queryKey: ['project', p.id, 'issues'], queryFn: () => get<Issue[]>(`/projects/${p.id}/issues`) })
  const { has } = useAuth()
  const [kind, setKind] = useState<'all' | 'issue' | 'snag'>('all')
  const [open, setOpen] = useState<number | null>(null)
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap justify-end gap-2">{has('snags') && <span className="mr-auto"><Tabs value={kind} onChange={setKind} items={[{ id: 'all', label: t('All') }, { id: 'issue', label: t('Issues') }, { id: 'snag', label: t('Snags') }]} /></span>}{has('snags') && <Add action="snag" label={t('Add a snag')} p={p} need="issue.report" />}<Add action="issue" label={t('Report an issue')} p={p} need="issue.report" /></div>
      <Load q={q}>{(all) => { const list = all.filter((x) => kind === 'all' || (x.kind === 'snag') === (kind === 'snag')); return <>
        {list.length ? <ul className="grid items-start gap-3 md:grid-cols-2">{list.map((x) => (
          <li key={x.id}><button type="button" onClick={() => setOpen(x.id)} className="flex w-full gap-4 rounded-card bg-white p-4 text-left shadow-card transition hover:shadow-lift">
            {x.photo_url && <img src={x.photo_url} alt="" className="size-20 shrink-0 rounded-2xl object-cover" />}
            <span className="min-w-0"><b className="block font-semibold">{say(x.title)}</b><span className="mb-2.5 block text-[15px] text-mute">{t(x.kind[0].toUpperCase() + x.kind.slice(1))}, {t(x.severity[0].toUpperCase() + x.severity.slice(1)).toLowerCase()}. {[x.location, x.assignee?.name ?? x.user?.name, day(x.created_at)].filter(Boolean).join(', ')}{x.due_date && x.status === 'open' && <span className={clsx('block', daysUntil(x.due_date) < 0 && 'font-medium text-bad')}>{t('Fix by {0}', day(x.due_date))}</span>}</span><Status s={x.status} /></span>
          </button></li>))}</ul> : <Card><Empty icon={ShieldCheck} title={t('No issues')}>{t('Report a crack, a missing safety net or a delay the moment someone sees it.')}</Empty></Card>}
        <Sheet open={open !== null} onClose={() => setOpen(null)} title={t('Issue')}>{(() => { const x = list.find((i) => i.id === open); return x && <IssueBody key={x.id} x={x} pid={p.id} onClose={() => setOpen(null)} /> })()}</Sheet>
      </> }}</Load>
    </div>
  )
}
function IssueBody({ x, pid, onClose }: { x: Issue; pid: number; onClose: () => void }) {
  const { can, has, user } = useAuth()
  const toast = useToast()
  const change = useMutation({ mutationFn: (b: object) => send('PATCH', `/projects/${pid}/issues/${x.id}`, b), onSuccess: () => toast(t('Saved')), onError: (e) => toast(e.message, 'bad') })
  const [how, setHow] = useState(x.resolution ?? '')
  const m = useMutation({ mutationFn: (status: string) => send('PATCH', `/projects/${pid}/issues/${x.id}`, { status, resolution: how || null }), onSuccess: () => { toast(t('Issue updated')); onClose() }, onError: (e) => toast(e.message, 'bad') })
  return (
    <div className="grid gap-4">
      {x.photo_url && <img src={x.photo_url} alt={t('Photo of the issue')} className="w-full rounded-card" />}
      <h3 className="text-xl font-semibold">{say(x.title)}</h3><div><Status s={x.status} /></div>{x.description && <p className="whitespace-pre-line">{x.description}</p>}
      {x.location && <p className="flex items-center gap-2"><MapPin className="size-5 text-ember" aria-hidden />{x.location}</p>}
      {has('snags') && x.status === 'open' && (can('task.manage') ? <div className="grid grid-cols-2 gap-3"><Who pid={pid} label={t('Who will fix it?')} value={x.assignee_id ?? 0} onChange={(id) => change.mutate({ assignee_id: id || null })} /><Field label={t('Fix by')}><input type="date" className="field px-3" value={x.due_date?.slice(0, 10) ?? ''} onChange={(e) => change.mutate({ due_date: e.target.value || null })} /></Field></div>
        : (x.assignee || x.due_date) && <p className="text-mute">{[x.assignee && (x.assignee.id === user!.id ? t('You') : x.assignee.name), x.due_date && t('Fix by {0}', day(x.due_date))].filter(Boolean).join(', ')}</p>)}
      {x.status === 'open' && can('task.update', 'task.manage') && <><label className="text-[15px] font-medium">{t('What was done to fix it?')}<textarea className="field mt-2 h-auto py-3" rows={3} value={how} onChange={(e) => setHow(e.target.value)} /></label><Button tone="brand" busy={m.isPending} disabled={!how.trim()} onClick={() => m.mutate('fixed')}>{t('Mark as fixed')}</Button></>}
      {x.status !== 'open' && x.resolution && <div className="rounded-3xl bg-white p-4"><p className="text-sm text-mute">{t('Fixed by')}</p><p>{x.resolution}</p></div>}
      {x.status === 'fixed' && can('task.verify') && <div className="grid gap-2"><Button tone="brand" busy={m.isPending} onClick={() => m.mutate('closed')}>{t('Checked, close it')}</Button><Button tone="line" disabled={m.isPending} onClick={() => m.mutate('open')}>{t('Not fixed, reopen')}</Button></div>}
    </div>
  )
}
