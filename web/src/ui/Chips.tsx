import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Check, Plus, Sparkles, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** One tap adds the words. A chip leaves once its words are in the box. */
export function Chips({ label, items, onPick, icon: Icon = Plus }: { label?: string; items: { key: string; text: ReactNode; note?: ReactNode; on?: boolean }[]; onPick: (key: string) => void; icon?: LucideIcon }) {
  if (!items.length) return null
  return (
    <div role="group" aria-label={label}>
      {label && <p className="mb-2 text-[15px] text-mute">{label}</p>}
      <div className="flex flex-wrap gap-2">
        <AnimatePresence mode="popLayout" initial={false}>
          {items.map((x) => (
            <motion.button layout key={x.key} type="button" aria-pressed={x.on} onClick={() => onPick(x.key)} exit={{ opacity: 0, scale: 0.9 }}
              className={`flex min-h-11 max-w-full items-center gap-2 rounded-3xl px-4 py-2 text-left text-[15px] leading-snug transition-colors ${x.on ? 'bg-ink text-white' : 'bg-peach text-ember hover:bg-[#ffdfca]'}`}>
              {x.on ? <Check className="size-4 shrink-0" aria-hidden /> : <Icon className="size-4 shrink-0" aria-hidden />}
              <span className="min-w-0"><span className="block font-medium break-words">{x.text}</span>{x.note && <span className={`block text-sm ${x.on ? 'text-white/80' : 'text-mute'}`}>{x.note}</span>}</span>
            </motion.button>
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}

/** The big "do it for me" button at the top of a form. */
export const FillButton = ({ title, note, onClick }: { title: string; note?: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="flex w-full items-center gap-3.5 rounded-3xl bg-ink p-3.5 text-left text-white transition active:scale-[0.99]">
    <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-amber text-ink"><Sparkles className="size-5" aria-hidden /></span>
    <span className="min-w-0 flex-1"><span className="block font-semibold">{title}</span>{note && <span className="block text-[15px] text-white/80">{note}</span>}</span>
    <ArrowRight className="size-5 shrink-0" aria-hidden />
  </button>
)
