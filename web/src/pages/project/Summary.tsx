import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Printer } from 'lucide-react'
import { Link } from 'react-router-dom'
import { get } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { day, inr, longDay, qty, today } from '../../lib/format'
import type { Balance, Bill, Category, Material, Money, ProjectDetail, Report, Task } from '../../lib/types'
import { Building } from '../../ui/Building'
import { Button, Meter, STATUS_LABEL } from '../../ui/kit'
import { finish, pace } from '../../ui/parts'
import { t } from '../../lib/i18n'

const H = ({ children }: { children: string }) => <h2 className="mt-8 mb-3 border-b border-line pb-2 text-lg font-semibold">{children}</h2>
const Row = ({ k, v }: { k: string; v: string }) => <tr className="border-b border-line/70"><td className="py-1.5 pr-4 text-mute">{t(k)}</td><td className="py-1.5 text-right font-medium tabular-nums">{v}</td></tr>

/** The whole project on one printable page. "Save as PDF" in the print window makes the file. */
export function Summary({ p }: { p: ProjectDetail }) {
  const { user, can, has } = useAuth()
  const full = can('finance.view')
  const money = useQuery({ queryKey: ['project', p.id, 'money'], queryFn: () => get<{ totals: Money | null; categories: Category[]; transactions: Bill[] }>(`/projects/${p.id}/money`), enabled: full })
  const tasks = useQuery({ queryKey: ['project', p.id, 'tasks'], queryFn: () => get<Task[]>(`/projects/${p.id}/tasks`), enabled: has('tasks') })
  const stock = useQuery({ queryKey: ['project', p.id, 'materials'], queryFn: () => get<{ balances: Balance[] }>(`/projects/${p.id}/materials`), enabled: has('materials') })
  const mats = useQuery({ queryKey: ['catalogue'], queryFn: () => get<Material[]>('/materials'), enabled: has('materials') })
  const reports = useQuery({ queryKey: ['project', p.id, 'reports'], queryFn: () => get<Report[]>(`/projects/${p.id}/reports`), enabled: has('reports') })
  const m = money.data?.totals
  const open = (tasks.data ?? []).filter((x) => !['done', 'verified'].includes(x.status))
  const ready = (!has('tasks') || tasks.isFetched) && (!has('materials') || stock.isFetched) && (!has('reports') || reports.isFetched) && (!full || money.isFetched)
  return (
    <div className="mx-auto max-w-4xl">
      <div className="no-print mb-4 flex justify-between"><Link to={`/projects/${p.id}`} className="flex h-11 items-center gap-2 font-medium"><ArrowLeft className="size-5" />{t('Back')}</Link><Button tone="brand" icon={Printer} disabled={!ready} onClick={() => print()}>{t('Print or save PDF')}</Button></div>
      <article className="rounded-card bg-white p-6 shadow-card md:p-10 print:p-0 print:shadow-none">
        <header className="flex items-start justify-between gap-6">
          <div><p className="font-medium text-ember">{user!.business.name}</p><h1 className="text-3xl font-semibold tracking-tight">{p.name}</h1><p className="text-mute">{[p.client_name, p.location].filter(Boolean).join(', ')}</p><p className="mt-4 text-5xl font-semibold tracking-tight">{p.progress}%</p><p>{pace(p)?.text}. {finish(p)}.</p><p className="mt-2 text-sm text-mute">{t('{0} to {1}. Report made {2} by {3}.', longDay(p.start_date), longDay(p.due_date), longDay(today()), user!.name)}</p></div>
          <Building floors={p.floors} progress={p.progress} animate={false} className="hidden w-52 shrink-0 sm:block" />
        </header>
        {m && <><H>{t('Money')}</H><div className="grid gap-x-12 sm:grid-cols-2"><table className="w-full self-start"><tbody><Row k="Budget" v={inr(m.budget)} /><Row k="Cost recorded" v={inr(m.recorded)} /><Row k="On order, bill not approved" v={inr(m.committed)} /><Row k={m.remaining < 0 ? 'Over budget' : 'Budget left'} v={inr(Math.abs(m.remaining))} /><Row k="Waiting for approval, not a cost yet" v={inr(m.pending)} /></tbody></table><table className="w-full self-start"><tbody>{m.contract !== undefined && <><Row k="Contract" v={inr(m.contract)} /><Row k="Billed to client" v={inr(m.billed!)} /><Row k="Received" v={inr(m.received!)} /><Row k="Client owes" v={inr(m.receivable!)} /></>}<Row k="Paid out" v={inr(m.paid)} /><Row k="Still to pay" v={inr(m.payable)} /></tbody></table></div>
          <H>{t('Cost by category')}</H><table className="w-full"><tbody>{money.data!.categories.map((c) => <Row key={c.category} k={c.category} v={inr(c.amount)} />)}</tbody></table></>}
        <H>{t('Stages')}</H><div className="grid gap-x-12 gap-y-3 sm:grid-cols-2">{p.stages.map((s) => <div key={s.id} className="break-inside-avoid"><p className="mb-1 flex justify-between text-[15px]"><span>{t(s.name)}</span><b className="font-semibold">{s.progress}%</b></p><Meter value={s.progress} className="h-2" label={t(s.name)} /></div>)}</div>
        {has('tasks') && <><H>{t('Open tasks')}</H>{open.length ? <table className="w-full text-[15px]"><tbody>{open.map((x) => <tr key={x.id} className="border-b border-line/70"><td className="py-1.5 pr-3">{x.title}</td><td className="pr-3 text-mute">{x.assignee?.name}</td><td className="pr-3 text-mute">{STATUS_LABEL(x.status)}</td><td className="text-right whitespace-nowrap">{x.due_date && day(x.due_date)}</td></tr>)}</tbody></table> : <p className="text-mute">{t('None.')}</p>}</>}
        {!!stock.data?.balances.length && <><H>{t('Stock at site')}</H><table className="w-full text-[15px]"><thead><tr className="text-left text-mute"><th className="font-normal">{t('Material')}</th><th className="text-right font-normal">{t('Received')}</th><th className="text-right font-normal">{t('Used')}</th><th className="text-right font-normal">{t('In stock')}</th></tr></thead><tbody>{stock.data.balances.map((b) => { const x = mats.data?.find((a) => a.id === b.material_id); return <tr key={b.material_id} className="border-b border-line/70 tabular-nums"><td className="py-1.5">{x?.name} <span className="text-mute">({t(x?.unit ?? '')})</span></td><td className="text-right">{qty(b.received)}</td><td className="text-right">{qty(b.used)}</td><td className="text-right font-medium">{qty(b.balance)}</td></tr> })}</tbody></table></>}
        {!!reports.data?.length && <><H>{t('Last seven reports')}</H><ul className="grid gap-2 text-[15px]">{reports.data.slice(0, 7).map((r) => <li key={r.id} className="grid grid-cols-[64px_1fr] gap-3"><span className="text-mute">{day(r.date)}</span><span>{r.work_done}{r.blockers && <span className="text-bad"> {r.blockers}</span>}</span></li>)}</ul></>}
      </article>
    </div>
  )
}
