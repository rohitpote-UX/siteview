import { useQuery } from '@tanstack/react-query'
import { Download, HandCoins, Users } from 'lucide-react'
import { useState } from 'react'
import { ActionSheet } from '../../forms/QuickAdd'
import { FormBody, METHODS, useFieldEntry } from '../../forms/forms'
import { download, get } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { day, inr, short, toPaise, today } from '../../lib/format'
import { t, useT } from '../../lib/i18n'
import type { ProjectDetail, Worker } from '../../lib/types'
import { DayBars } from '../../ui/Charts'
import { Avatar, Button, Card, Choice, Empty, Field, Head, Load, Sheet, useToast } from '../../ui/kit'

interface Muster { attendance: { id: number; status: string; overtime_hours: number; earned?: number; worker: Worker }[]; headcounts: { id: number; skill: string; count: number }[]; days: { date: string; workers: number }[]; cost: number | null; payments: { id: number; voucher_no: string; kind: string; amount: number; date: string; voided_at: string | null; worker: { name: string } }[] }
const DAY: Record<string, string> = { present: 'Present', half: 'Half day', absent: 'Absent' }

export function Labour({ p }: { p: ProjectDetail }) {
  const { can } = useAuth()
  const t = useT()
  const toast = useToast()
  const [date, setDate] = useState(today())
  const [sheet, setSheet] = useState<null | 'mark' | 'pay'>(null)
  const q = useQuery({ queryKey: ['project', p.id, 'labour', date], queryFn: () => get<Muster>(`/projects/${p.id}/labour?date=${date}`), placeholderData: (x) => x })
  const workers = useQuery({ queryKey: ['workers'], queryFn: () => get<Worker[]>('/workers') })
  const wages = can('labour.wages')
  return (
    <Load q={q}>
      {(d) => (
        <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
          <div className="grid gap-5">
            <Card className="p-6"><Head title={t('Workers on site, last 14 days')} className="mb-4" /><DayBars days={d.days} /></Card>
            {wages && <Card className="flex flex-wrap items-center justify-between gap-4 p-6"><div><p className="text-[15px] text-mute">{t('Wages earned on this project')}</p><p className="text-3xl font-semibold tabular-nums">{short(d.cost ?? 0)}</p></div><div className="flex gap-2">{can('finance.record') && <Button small tone="brand" icon={HandCoins} onClick={() => setSheet('pay')}>{t('Pay a worker')}</Button>}<Button small tone="line" icon={Download} onClick={() => download(`/projects/${p.id}/export/attendance`, `${p.name} attendance.csv`).catch((e) => toast(e.message, 'bad'))}>{t('Excel')}</Button></div></Card>}
            {!!d.payments.length && <Card className="p-6"><Head title={t('Wage payments')} className="mb-2" /><ul className="divide-y divide-line">{d.payments.map((x) => <li key={x.id} className="flex justify-between gap-3 py-3"><span><b className="block font-medium">{x.worker.name}</b><span className="text-sm text-mute">{x.voucher_no}, {day(x.date)}, {t(x.kind === 'wage' ? 'Wages' : 'Advance')}</span></span><b className="font-semibold tabular-nums">{inr(x.amount)}</b></li>)}</ul></Card>}
          </div>
          <Card className="p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><label className="flex items-center gap-3 font-semibold">{t('Attendance')}<input type="date" aria-label={t('Attendance date')} className="field h-11 w-auto px-3 font-normal" max={today()} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>{can('labour.mark') && <Button small icon={Users} onClick={() => setSheet('mark')}>{t('Mark')}</Button>}</div>
            {!d.attendance.length && !d.headcounts.length ? <Empty icon={Users} title={t('Not marked for this day')}>{t('Mark by name, or just count people by trade.')}</Empty> : <>
              {!!d.headcounts.length && <div className="mb-4 flex flex-wrap gap-2">{d.headcounts.filter((h) => h.count).map((h) => <span key={h.id} className="rounded-full bg-peach px-4 py-2 font-medium text-ember">{h.count} {t(h.skill)}</span>)}</div>}
              <ul className="divide-y divide-line">{d.attendance.map((a) => <li key={a.id} className="flex items-center gap-3 py-3"><Avatar name={a.worker.name} /><span className="min-w-0 flex-1"><b className="block truncate font-medium">{a.worker.name}</b><span className="text-sm text-mute">{t(a.worker.skill)}</span></span><span className="text-right"><span className="block font-medium">{t(DAY[a.status])}{+a.overtime_hours > 0 && ` +${+a.overtime_hours}h`}</span>{a.earned !== undefined && <span className="text-sm text-mute tabular-nums">{inr(a.earned)}</span>}</span></li>)}</ul></>}
          </Card>
          <ActionSheet action={sheet === 'mark' ? 'attendance' : null} projectId={p.id} onClose={() => setSheet(null)} />
          <Sheet open={sheet === 'pay'} onClose={() => setSheet(null)} title={t('Pay a worker')}><PayWorker pid={p.id} workers={workers.data ?? []} onDone={() => setSheet(null)} /></Sheet>
        </div>
      )}
    </Load>
  )
}

function PayWorker({ pid, workers, onDone }: { pid: number; workers: Worker[]; onDone: () => void }) {
  const [f, set] = useState({ worker_id: 0, amount: '', kind: 'wage', method: 'cash' as string, date: today() })
  const w = workers.find((x) => x.id === f.worker_id)
  const m = useFieldEntry(onDone)
  return (
    <FormBody busy={m.isPending} label={t('Save payment')} disabled={!w || !(+f.amount > 0)} onSubmit={() => m.mutate([{ method: 'POST', path: `/projects/${pid}/worker-payments`, label: `${t(f.kind === 'wage' ? 'Wages' : 'Advance')}, ${w!.name}`, json: { ...f, amount: toPaise(f.amount) } }])}>
      <Field label={t('Worker')} hint={w && ((w.balance ?? 0) >= 0 ? t('{0} earned and not paid, all sites', inr(w.balance ?? 0)) : t('{0} already taken in advance', inr(-(w.balance ?? 0))))}><select className="field" value={f.worker_id} onChange={(e) => set({ ...f, worker_id: +e.target.value })}><option value={0} disabled>{t('Choose')}</option>{workers.map((x) => <option key={x.id} value={x.id}>{x.name}, {t(x.skill)}</option>)}</select></Field>
      <Choice label={t('What is it?')} value={f.kind} onChange={(v) => set({ ...f, kind: v })} items={[{ id: 'wage', label: t('Wages') }, { id: 'advance', label: t('Advance') }]} />
      <Field label={t('Amount')}><input className="field text-xl font-semibold" type="number" inputMode="decimal" min="1" step="0.01" required value={f.amount} onChange={(e) => set({ ...f, amount: e.target.value })} /></Field>
      <Choice label={t('How?')} value={f.method} onChange={(v) => set({ ...f, method: v })} items={[...METHODS]} />
      <p className="text-sm text-mute">{t('This records a payment you have made. Site View does not move money.')}</p>
    </FormBody>
  )
}
