import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Sparkles, X } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useActions, type Action } from '../forms/actions'
import { Ask } from '../forms/Ask'
import { ActionSheet } from '../forms/QuickAdd'
import { useAuth } from '../lib/auth'
import { today } from '../lib/format'
import { useT } from '../lib/i18n'
import { hint, useReady, type Ready, type Start } from '../lib/suggest'

const hidden = (): string[] => { const s = JSON.parse(localStorage.getItem('sv.later') ?? 'null'); return s?.day === today() ? s.keys : [] }
const keyOf = (r: Ready) => [r.do, r.project_id, ...r.title.v].join('|')

/** Home screen helper: what can be finished in a tap or two, and one box for everything else. */
export function Assistant() {
  const t = useT()
  const go = useNavigate()
  const items = useReady()
  const [later, setLater] = useState(hidden)
  const [open, setOpen] = useState<{ a: Action; start: Start; pid?: number } | null>(null)
  const actions = useActions()
  const { has } = useAuth()
  const list = items.filter((r) => !later.includes(keyOf(r))).slice(0, 4)
  if (!actions.length || !has('assistant')) return null
  const skip = (r: Ready) => { const keys = [...later, keyOf(r)]; setLater(keys); localStorage.setItem('sv.later', JSON.stringify({ day: today(), keys })) }
  return (
    <section aria-label={t('Assistant')} className="rounded-card bg-white p-4 shadow-card sm:p-5">
      <div className="mb-4 flex items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-ink text-amber"><Sparkles className="size-5" aria-hidden /></span><div><h2 className="text-lg leading-tight font-semibold">{t('Assistant')}</h2><p className="text-sm text-mute">{t('Filled from your own records. You check it, then send.')}</p></div></div>
      <Ask onOpen={(a, start, pid) => setOpen({ a, start, pid })} />
      <ul className="grid gap-2 not-empty:mt-4">
        <AnimatePresence initial={false}>
          {list.map((r) => (
            <motion.li key={keyOf(r)} layout exit={{ opacity: 0, x: 40 }} className="flex items-center gap-1 rounded-3xl bg-sunk">
              <button type="button" onClick={() => r.do === 'update' ? go(`/projects/${r.project_id}/client`) : setOpen({ a: r.do, start: r.start, pid: r.project_id })} className="flex min-w-0 flex-1 items-center gap-3 rounded-3xl py-3 pl-4 text-left">
                <span className="min-w-0 flex-1"><span className="block font-medium">{hint(r.title)}</span><span className="block text-[15px] text-mute">{r.project}. {hint(r.detail)}</span></span><ArrowRight className="size-5 shrink-0 text-ember" aria-hidden />
              </button>
              <button type="button" aria-label={t('Not today: {0}', hint(r.title))} onClick={() => skip(r)} className="grid size-11 shrink-0 place-items-center rounded-full text-mute"><X className="size-4" aria-hidden /></button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <ActionSheet action={open?.a ?? null} start={open?.start} site={open?.pid} onClose={() => setOpen(null)} />
    </section>
  )
}
