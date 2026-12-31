import clsx from 'clsx'
import { motion } from 'framer-motion'
import { ArrowUpRight, ChevronRight, MapPin, TriangleAlert, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { daysUntil, longDay, short } from '../lib/format'
import type { Alert, Photo, Project } from '../lib/types'
import { Building } from './Building'
import { IconButton, Meter } from './kit'
import { say, rich, t } from '../lib/i18n'

export function finish(p: { due_date: string; status: string }) {
  if (p.status === 'completed') return t('Completed')
  const d = daysUntil(p.due_date)
  return d < 0 ? t('{0} days late', -d) : d === 0 ? t('Due today') : t('{0} days left', d)
}

/** Behind means more than five points under the plan. Smaller gaps are noise. */
export const pace = (p: Project) => p.status !== 'active' ? null : p.progress < p.planned_progress - 5 ? { text: t('{0}% behind plan', p.planned_progress - p.progress), cls: 'text-bad' } : { text: t(p.progress > p.planned_progress + 5 ? 'Ahead of plan' : 'On plan'), cls: 'text-good' }

export function ProjectCard({ p, className }: { p: Project; className?: string }) {
  const s = pace(p)
  return (
    <Link to={`/projects/${p.id}`} className={clsx('group relative flex flex-col overflow-hidden rounded-card bg-white shadow-card transition hover:shadow-lift active:scale-[0.99]', className)}>
      <div className="relative h-48 bg-linear-to-b from-[#ffe3d0] to-[#fbf3ed]">
        <Building floors={p.floors} progress={p.progress} className="absolute inset-x-0 bottom-0 mx-auto h-[94%]" />
        <span className="absolute top-4 left-4 rounded-full bg-white/85 px-3 py-1 text-sm font-medium">{p.stage && t(p.stage)}</span>
        <span className="absolute top-3 right-3 grid size-10 place-items-center rounded-full bg-white/85 transition group-hover:bg-ink group-hover:text-white"><ArrowUpRight className="size-5" aria-hidden /></span>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="truncate text-lg font-semibold tracking-tight">{p.name}</h3><p className="flex items-center gap-1 truncate text-[15px] text-mute"><MapPin className="size-4 shrink-0" aria-hidden />{p.location ?? t('No address yet')}</p></div><span className="text-3xl font-semibold tracking-tight tabular-nums">{p.progress}<span className="text-lg">%</span></span></div>
        <Meter value={p.progress} plan={p.planned_progress} label={t('{0} progress', p.name)} />
        <div className="flex justify-between gap-3 text-[15px]">{s ? <span className={clsx('font-medium', s.cls)}>{s.text}</span> : <span className="text-mute">{t((p.status[0].toUpperCase() + p.status.slice(1)).replace('_', ' '))}</span>}<span className="text-mute" title={longDay(p.due_date)}>{finish(p)}</span></div>
        {p.money && !!p.budget && <p className="border-t border-line pt-3 text-[15px] text-mute">{rich('Spent {0} of {1}', <b className={clsx('font-semibold', p.money.recorded > p.budget ? 'text-bad' : 'text-ink')}>{short(p.money.recorded)}</b>, short(p.budget))}</p>}
      </div>
    </Link>
  )
}

export function AlertList({ items, showProject = true }: { items: Alert[]; showProject?: boolean }) {
  return (
    <ul className="grid gap-2">
      {items.map((a, i) => (
        <motion.li key={a.type + a.project_id + a.title + a.detail} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 6) * 0.04 }}>
          <Link to={a.link} className="flex items-center gap-3.5 rounded-3xl bg-white p-3.5 shadow-card transition hover:shadow-lift active:scale-[0.99]">
            <span className={clsx('grid size-11 shrink-0 place-items-center rounded-2xl', a.level === 'high' ? 'bg-badbg text-bad' : 'bg-warnbg text-warn')}><TriangleAlert className="size-5" aria-hidden /><span className="sr-only">{a.level === 'high' ? t('Urgent') : t('Soon')}</span></span>
            <span className="min-w-0 flex-1"><span className="block font-medium">{say(a.title)}</span><span className="block text-[15px] text-mute">{showProject && <>{a.project}. </>}{say(a.detail)}</span></span>
            <ChevronRight className="size-5 shrink-0 text-mute" aria-hidden />
          </Link>
        </motion.li>
      ))}
    </ul>
  )
}

export function PhotoStrip({ photos, label }: { photos: Photo[]; label: (p: Photo) => string }) {
  const [open, setOpen] = useState<Photo | null>(null)
  return (
    <>
      <div className="no-bar -mx-1 flex snap-x gap-3 overflow-x-auto p-1">
        {photos.map((p) => <button key={p.id} type="button" onClick={() => setOpen(p)} className="relative aspect-4/5 w-40 shrink-0 snap-start overflow-hidden rounded-3xl"><img src={p.url} alt={p.caption ?? t('Site photo')} loading="lazy" className="size-full object-cover" /><span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/75 to-transparent p-3 pt-10 text-left text-sm font-medium text-white">{label(p)}</span></button>)}
      </div>
      <Viewer photo={open} onClose={() => setOpen(null)} text={open ? label(open) : ''} />
    </>
  )
}

export function Viewer({ photo, onClose, text }: { photo: Photo | null; onClose: () => void; text: string }) {
  if (!photo) return null
  return (
    <dialog ref={(d) => { if (d && !d.open) d.showModal() }} onClose={onClose} onClick={onClose} aria-label={photo.caption ?? t('Site photo')} className="m-auto max-h-none max-w-none bg-transparent p-3 backdrop:bg-black/85">
      <img src={photo.url} alt={photo.caption ?? t('Site photo')} className="max-h-[82dvh] max-w-[94vw] rounded-3xl object-contain" />
      <p className="mt-3 text-center font-medium text-white">{[photo.caption, text].filter((x, i, a) => x && a.indexOf(x) === i).join(', ')}</p>
      <IconButton icon={X} label={t('Close')} onClick={onClose} className="fixed top-4 right-4" />
    </dialog>
  )
}

export const Stat = ({ label, children, note, tone }: { label: string; children: React.ReactNode; note?: React.ReactNode; tone?: string }) => (
  <div className="min-w-0"><p className="text-[15px] text-mute">{label}</p><p className={clsx('text-2xl font-semibold tracking-tight tabular-nums', tone)}>{children}</p>{note && <p className="text-sm text-mute">{note}</p>}</div>
)

