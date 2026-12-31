import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { CheckCheck, ListChecks, MapPin, Plus, ReceiptIndianRupee, Truck, Undo2, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ActionSheet } from '../../forms/QuickAdd'
import { get, send } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { day, inr, qty, time } from '../../lib/format'
import { t, useT } from '../../lib/i18n'
import { here } from '../../lib/place'
import type { CheckInRow, Inspection, Machine, MachineLog, ProjectDetail } from '../../lib/types'
import { Avatar, Button, Card, Empty, Head, IconButton, Load, Sheet, useToast } from '../../ui/kit'
import { Stat } from '../../ui/parts'
import { ROLES } from '../Team'

// ---- Quality and safety checks ----
export function ChecksTab({ p }: { p: ProjectDetail }) {
  const t = useT()
  const { can } = useAuth()
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<Inspection | null>(null)
  const q = useQuery({ queryKey: ['project', p.id, 'checks'], queryFn: () => get<Inspection[]>(`/projects/${p.id}/checks`) })
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap justify-end gap-2">{can('project.manage') && <Link to="/checklists" className="inline-flex h-13 items-center rounded-full border border-line bg-white px-6 font-medium">{t('Checklists')}</Link>}{can('issue.report', 'report.submit', 'task.verify', 'project.manage') && <Button icon={Plus} onClick={() => setAdding(true)}>{t('Start a check')}</Button>}</div>
      <Load q={q}>{(list) => list.length ? <ul className="grid gap-3 md:grid-cols-2">{list.map((x) => {
        const bad = x.answers.filter((a) => a.a === 'no').length
        return <li key={x.id}><button type="button" onClick={() => setOpen(x)} className="flex w-full items-center gap-4 rounded-card bg-white p-4 text-left shadow-card transition hover:shadow-lift"><span className={clsx('grid size-12 shrink-0 place-items-center rounded-2xl', x.passed ? 'bg-goodbg text-good' : 'bg-badbg text-bad')}>{x.passed ? <CheckCheck className="size-6" aria-hidden /> : <X className="size-6" aria-hidden />}</span><span className="min-w-0 flex-1"><b className="block font-semibold">{t(x.name)}</b><span className="block text-[15px] text-mute">{[x.location, day(x.date), x.user?.name].filter(Boolean).join(', ')}</span><span className={clsx('text-[15px] font-medium', x.passed ? 'text-good' : 'text-bad')}>{x.passed ? t('Everything passed') : bad === 1 ? t('1 point failed') : t('{0} points failed', bad)}</span></span></button></li>
      })}</ul> : <Card><Empty icon={ListChecks} title={t('No checks yet')}>{t('Check before pouring, before covering pipes and once a week for safety.')}</Empty></Card>}</Load>
      <ActionSheet action={adding ? 'check' : null} projectId={p.id} onClose={() => setAdding(false)} />
      <Sheet open={!!open} onClose={() => setOpen(null)} title={t(open?.name ?? '')}>{open && <div className="grid gap-4"><p className="text-mute">{[open.location, day(open.date), open.user?.name].filter(Boolean).join(', ')}</p>{open.photo_url && <img src={open.photo_url} alt={t('Photo from the check')} className="w-full rounded-card" />}
        <ol className="divide-y divide-line rounded-card bg-white px-5">{open.answers.map((a, i) => <li key={i} className="flex justify-between gap-4 py-3"><span>{t(a.q)}{a.note && <span className="block text-[15px] text-bad">{a.note}</span>}</span><b className={clsx('shrink-0 font-semibold', a.a === 'yes' ? 'text-good' : a.a === 'no' ? 'text-bad' : 'text-mute')}>{t(a.a === 'yes' ? 'Yes' : a.a === 'no' ? 'No' : 'Does not apply')}</b></li>)}</ol></div>}</Sheet>
    </div>
  )
}

// ---- Machines at this site ----
export const units = (u: string) => t(u === 'hour' ? 'hours' : 'days')
export function MachinesTab({ p }: { p: ProjectDetail }) {
  const t = useT()
  const { can, user } = useAuth()
  const toast = useToast()
  const [adding, setAdding] = useState(false)
  const q = useQuery({ queryKey: ['project', p.id, 'machines'], queryFn: () => get<{ machines: Machine[]; logs: MachineLog[]; diesel_30: number }>(`/projects/${p.id}/machines`) })
  const m = useMutation({ mutationFn: ([path]: [string, string]) => send<{ voucher_no?: string }>('POST', `/projects/${p.id}/${path}`), onSuccess: (r, [, msg]) => toast(r.voucher_no ? t('Bill {0} made', r.voucher_no) : t(msg)), onError: (e) => toast(e.message, 'bad') })
  const manage = can('project.manage', 'finance.record')
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap justify-end gap-2">{manage && <Link to="/machines" className="inline-flex h-13 items-center rounded-full border border-line bg-white px-6 font-medium">{t('All machines')}</Link>}{can('report.submit', 'labour.mark', 'stock.manage', 'project.manage') && <Button icon={Plus} onClick={() => setAdding(true)}>{t('Add machine hours')}</Button>}</div>
      <Load q={q}>{(d) => (
        <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
          <Card className="p-6"><Head title={t('Machines here')} className="mb-2" />
            {d.machines.length ? <ul className="divide-y divide-line">{d.machines.map((x) => <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><span className="min-w-0"><b className="block font-semibold">{x.name}</b><span className="block text-[15px] text-mute">{[x.hired ? t('Hired from {0}', x.party?.name ?? t('someone')) : t('Our own'), x.return_on && t('goes back {0}', day(x.return_on))].filter(Boolean).join(', ')}</span>{x.hired && !!x.unbilled && <span className="block text-[15px]">{t('{0} {1} not billed yet', qty(x.unbilled), units(x.unit))}{x.unbilled_amount !== undefined && `, ${inr(x.unbilled_amount)}`}</span>}</span>
              {x.hired && can('finance.record') && !!x.unbilled_amount && <Button small tone="soft" icon={ReceiptIndianRupee} busy={m.isPending} onClick={() => { if (confirm(t('Make one bill of {0} for {1}?', inr(x.unbilled_amount!), x.name))) m.mutate([`machines/${x.id}/bill`, '']) }}>{t('Make the bill')}</Button>}</li>)}</ul> : <Empty icon={Truck} title={t('No machine at this site')}>{t('Add a JCB, mixer or shuttering set under Machines and choose this site.')}</Empty>}
            {d.diesel_30 > 0 && <div className="border-t border-line pt-4"><Stat label={t('Diesel, last 30 days')}>{qty(d.diesel_30)} {t('litres')}</Stat></div>}</Card>
          <Card className="p-6"><Head title={t('Work log')} className="mb-2" />{d.logs.length ? <ul className="divide-y divide-line">{d.logs.map((l) => <li key={l.id} className="flex items-center justify-between gap-3 py-3"><span className="min-w-0"><b className="block font-medium">{l.machine.name}</b><span className="block text-sm text-mute">{[day(l.date), l.user?.name, +l.diesel > 0 && t('{0} litres of diesel', qty(+l.diesel)), l.note].filter(Boolean).join(', ')}</span></span><span className="flex shrink-0 items-center gap-2"><span className="text-right"><b className="block font-semibold tabular-nums">{qty(+l.quantity)} {units(l.machine.unit)}</b>{!!l.amount && <span className="text-sm text-mute tabular-nums">{inr(l.amount)}</span>}</span>{!l.transaction_id && (manage || l.user_id === user!.id) && <IconButton icon={Undo2} label={t('Remove this entry')} className="border-0" onClick={() => { if (confirm(t('Remove this entry?'))) m.mutate([`machine-logs/${l.id}/void`, 'Removed']) }} />}</span></li>)}</ul> : <p className="py-3 text-mute">{t('No hours yet.')}</p>}</Card>
        </div>)}</Load>
      <ActionSheet action={adding ? 'machine' : null} projectId={p.id} onClose={() => setAdding(false)} />
    </div>
  )
}

// ---- Who reached the site, and when ----
const away = (m: number | null) => m === null ? t('no location') : m < 300 ? t('at the site') : m < 1000 ? t('{0} m away', m) : t('{0} km away', qty(+(m / 1000).toFixed(1)))
export function StaffTab({ p }: { p: ProjectDetail }) {
  const t = useT()
  const toast = useToast()
  const q = useQuery({ queryKey: ['project', p.id, 'check-ins'], queryFn: () => get<{ site: { lat: number | null; lng: number | null }; rows: CheckInRow[] }>(`/projects/${p.id}/check-ins`) })
  const place = useMutation({ mutationFn: async () => { const at = await here(); if (!at) throw new Error(t('This phone did not give a location.')); return send('PUT', `/projects/${p.id}/place`, at) }, onSuccess: () => toast(t('Site location saved')), onError: (e) => toast(e.message, 'bad') })
  return (
    <Load q={q}>{(d) => {
      const days = [...new Set(d.rows.map((r) => r.date.slice(0, 10)))]
      return (
        <div className="grid max-w-3xl gap-5">
          <Card className={clsx('flex flex-wrap items-center justify-between gap-4 p-5', d.site.lat === null && 'bg-warnbg!')}><span className="min-w-0 flex-1 basis-60"><b className="block font-semibold">{d.site.lat === null ? t('Tell us where this site is') : t('Site location is saved')}</b><span className="text-[15px] text-mute">{t('Stand at the site and tap once. Then each check-in shows how far away it was.')}</span></span><Button small tone="line" icon={MapPin} busy={place.isPending} onClick={() => place.mutate()}>{d.site.lat === null ? t('I am at the site') : t('Set it again')}</Button></Card>
          {days.length ? days.map((x) => <Card key={x} className="p-6"><Head title={day(x, { weekday: 'long', day: 'numeric', month: 'short' })} className="mb-1" /><ul className="divide-y divide-line">{d.rows.filter((r) => r.date.startsWith(x)).map((r) => <li key={r.id} className="flex items-center gap-3 py-3"><Avatar name={r.user.name} /><span className="min-w-0 flex-1"><b className="block truncate font-medium">{r.user.name}</b><span className="text-sm text-mute">{t(ROLES[r.user.role][0])}</span></span><span className="text-right text-[15px]"><span className="block">{t('Came')} <b className="font-semibold">{r.in_at && time(r.in_at)}</b> <span className={clsx((r.in_distance ?? 0) >= 300 ? 'text-warn' : 'text-mute')}>{(d.site.lat !== null || r.in_lat === null) && away(r.in_distance)}</span></span><span className="block">{r.out_at ? <>{t('Went')} <b className="font-semibold">{time(r.out_at)}</b></> : <span className="text-mute">{t('Not checked out')}</span>}</span></span></li>)}</ul></Card>) : <Card><Empty icon={MapPin} title={t('No check-ins yet')}>{t('Staff see a check-in button on their Today screen.')}</Empty></Card>}
          <p className="text-sm text-mute">{t('Location is taken only at the moment someone taps. Nobody is followed during the day.')}</p>
        </div>)
    }}</Load>
  )
}
