import { useQuery } from '@tanstack/react-query'
import { ClipboardList, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { get } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useT } from '../lib/i18n'
import type { Start } from '../lib/suggest'
import type { Project } from '../lib/types'
import { Empty, Field, Sheet } from '../ui/kit'
import { ACTIONS, useActions, type Action } from './actions'
import { Ask } from './Ask'
import { AttendanceForm } from './Attendance'
import { BillForm, IssueForm, MaterialForm, PhotosForm, ReportForm } from './forms'
import { CheckForm, MachineLogForm, SnagForm } from './more'

const FORMS = { report: ReportForm, attendance: AttendanceForm, photos: PhotosForm, material: MaterialForm, issue: IssueForm, bill: BillForm, snag: SnagForm, check: CheckForm, machine: MachineLogForm }

/** One form in a sheet. projectId fixes the site. Otherwise it is shown and can be changed: `site` if we have a guess, else the last one used. */
export function ActionSheet({ action, onClose, projectId, site, start }: { action: Action | null; onClose: () => void; projectId?: number; site?: number; start?: Start }) {
  const t = useT()
  const q = useQuery({ queryKey: ['projects'], queryFn: () => get<Project[]>('/projects') })
  const list = (q.data ?? []).filter((p) => p.status !== 'completed')
  const [picked, setPicked] = useState<{ id: number; start?: Start } | null>(null)
  const last = Number(localStorage.getItem('sv.site'))
  const pid = projectId ?? (picked?.start === start ? picked?.id : undefined) ?? site ?? (list.some((p) => p.id === last) ? last : list[0]?.id)
  const project = q.data?.find((p) => p.id === pid)
  const Form = action && FORMS[action]

  return (
    <Sheet open={!!action} onClose={onClose} title={t(ACTIONS.find((a) => a.id === action)?.label ?? '')}>
      {!projectId && list.length > 1 && (
        <div className="mb-5"><Field label={t('Project')}><select className="field" value={pid} onChange={(e) => { setPicked({ id: +e.target.value, start }); localStorage.setItem('sv.site', e.target.value) }}>{list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field></div>
      )}
      {Form && project ? <Form key={project.id} project={project} start={start} onDone={onClose} /> : q.isFetched && <Empty icon={ClipboardList} title={t('No open project')}>{t('Ask your manager to add you to a project, or create one first.')}</Empty>}
    </Sheet>
  )
}

export function QuickAdd({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT()
  const actions = useActions()
  const { has } = useAuth()
  const [action, setAction] = useState<Action | null>(null)
  const [start, setStart] = useState<Start>()
  const [pid, setPid] = useState<number>()
  const show = (a: Action, s?: Start, p?: number) => { onClose(); setStart(s); setPid(p); setAction(a) }
  return (
    <>
      <Sheet open={open} onClose={onClose} title={t('What do you want to add?')}>
        {!!actions.length && has('assistant') && <div className="mb-5"><Ask onOpen={show} /></div>}
        <div className="grid grid-cols-2 gap-3">{actions.map((a) => <ActionTile key={a.id} icon={a.icon} label={t(a.label)} onClick={() => show(a.id)} />)}</div>
        {!actions.length && <Empty icon={ClipboardList} title={t('Nothing to add')}>{t('Your role is view only here.')}</Empty>}
      </Sheet>
      <ActionSheet action={action} start={start} site={pid} onClose={() => setAction(null)} />
    </>
  )
}

export const ActionTile = ({ icon: Icon, label, onClick, big, note }: { icon: LucideIcon; label: string; onClick: () => void; big?: boolean; note?: string }) => (
  <button type="button" onClick={onClick} className={big
    ? 'flex min-h-36 flex-col justify-between gap-4 rounded-card bg-linear-to-br from-[#e85207] to-[#b93b00] p-5 text-left text-white shadow-card transition active:scale-[0.98]'
    : 'flex min-h-30 flex-col justify-between rounded-card bg-white p-4 text-left shadow-card transition hover:shadow-lift active:scale-[0.98]'}>
    <span className={big ? 'grid size-12 place-items-center rounded-2xl bg-white/20' : 'grid size-12 place-items-center rounded-2xl bg-peach text-ember'}><Icon className="size-6" aria-hidden /></span>
    <span><span className="block text-[17px] leading-tight font-semibold">{label}</span>{note && <span className="mt-1 block text-[15px]">{note}</span>}</span>
  </button>
)
