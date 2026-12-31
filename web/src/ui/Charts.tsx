import clsx from 'clsx'
import { motion } from 'framer-motion'
import { useState } from 'react'
import { day, inr, short } from '../lib/format'
import type { Category, Money, MonthFlow } from '../lib/types'
import { t } from '../lib/i18n'

// Checked for colour-blind separation on white: in = amber, out = burnt orange.
const IN = '#EE9A0C', OUT = '#C23F00'

const Tip = ({ children, x }: { children: React.ReactNode; x: number }) => (
  <div className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-xl bg-ink px-3 py-2 text-[13px] whitespace-nowrap text-white shadow-lift" style={{ left: `clamp(70px, ${x}%, calc(100% - 70px))` }}>{children}</div>
)

export function CashFlow({ months }: { months: MonthFlow[] }) {
  const [at, setAt] = useState<number | null>(null)
  const two = months.some((m) => m.in !== undefined)
  const max = Math.max(1, ...months.flatMap((m) => [m.in ?? 0, m.out]))
  const name = (m: string, long = false) => day(`${m}-01`, long ? { month: 'long', year: 'numeric' } : { month: 'short' })
  return (
    <figure>
      {two && <figcaption className="mb-4 flex gap-5 text-sm text-mute"><span className="flex items-center gap-2"><i className="size-3 rounded-sm" style={{ background: IN }} />{t('Money in')}</span><span className="flex items-center gap-2"><i className="size-3 rounded-sm" style={{ background: OUT }} />{t('Money out')}</span></figcaption>}
      <div className="relative">
        {at !== null && <Tip x={((at + 0.5) / months.length) * 100}><b>{name(months[at].month, true)}</b>{two && <><br />{t('In')} {inr(months[at].in ?? 0)}</>}<br />{t('Out')} {inr(months[at].out)}</Tip>}
        <div className="flex h-44 items-end border-b border-line" onMouseLeave={() => setAt(null)}>
          {months.map((m, i) => (
            <button key={m.month} type="button" aria-label={`${name(m.month, true)}: ${two ? `${t('Money in')} ${inr(m.in ?? 0)}, ` : ''}${t('Money out')} ${inr(m.out)}`} onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} onClick={() => setAt(i)}
              className={clsx('flex h-full flex-1 items-end justify-center gap-0.5 rounded-t-lg', at === i && 'bg-sunk')}>
              {(two ? [[m.in ?? 0, IN], [m.out, OUT]] as const : [[m.out, OUT]] as const).map(([v, c]) => <motion.span key={c} className="w-full max-w-5 rounded-t" style={{ background: c }} initial={{ height: 0 }} animate={{ height: `${(v / max) * 94}%` }} transition={{ duration: 0.6, delay: i * 0.04, ease: 'easeOut' }} />)}
            </button>
          ))}
        </div>
        <div className="mt-2 flex text-center text-[13px] text-mute" aria-hidden>{months.map((m) => <span key={m.month} className="flex-1">{name(m.month)}<br /><span className="text-ink">{short(two ? (m.in ?? 0) - m.out : m.out)}</span></span>)}</div>
        {two && <p className="mt-1 text-center text-[13px] text-mute">{t('Difference each month')}</p>}
      </div>
    </figure>
  )
}

export function Categories({ rows }: { rows: Category[] }) {
  const top = rows.slice(0, 6)
  const rest = rows.slice(6).reduce((s, r) => s + r.amount, 0)
  const list = rest ? [...top, { category: 'Everything else', amount: rest }] : top
  const total = rows.reduce((s, r) => s + r.amount, 0) || 1
  return (
    <ul className="grid gap-3.5">
      {list.map((r, i) => (
        <li key={r.category}>
          <div className="mb-1.5 flex justify-between gap-3 text-[15px]"><span>{t(r.category)}</span><span className="tabular-nums"><b className="font-semibold">{short(r.amount)}</b> <span className="text-mute">{Math.round((r.amount / total) * 100)}%</span></span></div>
          <div className="h-2.5 rounded bg-sunk"><motion.div className="h-full rounded" style={{ background: OUT }} initial={{ width: 0 }} animate={{ width: `${(r.amount / list[0].amount) * 100}%` }} transition={{ duration: 0.6, delay: i * 0.05, ease: 'easeOut' }} /></div>
        </li>
      ))}
    </ul>
  )
}

/** Three blocks standing side by side, their widths true to the money: spent, on order, left. */
export function BudgetBlocks({ m }: { m: Money }) {
  const over = m.remaining < 0
  const base = Math.max(m.budget, m.recorded + m.committed) || 1
  const blocks = [
    { k: 'Spent', v: m.recorded, cls: 'bg-linear-to-b from-[#e85207] to-[#c23f00] text-white', h: 100 },
    { k: 'On order', v: m.committed, cls: 'bg-amber text-ink', h: 82 },
    { k: 'Left', v: Math.max(0, m.remaining), cls: 'bg-sunk hatch text-ink', h: 64 },
  ].filter((b) => b.v > 0)
  if (!m.budget) return <p className="text-[15px] text-mute">{t('Set a budget for this project to see what is left.')}</p>
  return (
    <div>
      <div className="flex h-32 items-end gap-1" aria-hidden>
        {blocks.map((b, i) => <motion.div key={b.k} className={clsx('min-w-2.5 origin-bottom rounded-2xl', b.cls)} style={{ flexBasis: `${(b.v / base) * 100}%`, height: `${b.h}%` }} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.55, delay: i * 0.08, ease: [0.2, 0.8, 0.2, 1] }}>
          {b.v / base > 0.2 && <span className="block p-3.5 text-xl font-semibold tabular-nums">{Math.round((b.v / m.budget) * 100)}%</span>}
        </motion.div>)}
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-3">
        {[['Spent', m.recorded, 'bg-[#d94800]'], ['On order', m.committed, 'bg-amber'], [over ? 'Over budget' : 'Left', Math.abs(m.remaining), over ? 'bg-bad' : 'bg-[#e2d8cf]']].map(([k, v, dot]) => (
          <div key={k as string}><dt className="flex items-center gap-1.5 text-sm text-mute"><i className={clsx('size-2.5 shrink-0 rounded-sm', dot as string)} />{t(k as string)}</dt><dd className={clsx('text-lg font-semibold tabular-nums', k === 'Over budget' && 'text-bad')} title={inr(v as number)}>{short(v as number)}</dd></div>
        ))}
      </dl>
    </div>
  )
}

export function DayBars({ days }: { days: { date: string; workers: number }[] }) {
  const [at, setAt] = useState<number | null>(null)
  const max = Math.max(1, ...days.map((d) => d.workers))
  return (
    <div className="relative" onMouseLeave={() => setAt(null)}>
      {at !== null && <Tip x={((at + 0.5) / days.length) * 100}><b>{day(days[at].date, { weekday: 'short', day: 'numeric', month: 'short' })}</b><br />{days[at].workers} {t('workers')}</Tip>}
      <div className="flex h-28 items-end gap-1 border-b border-line">
        {days.map((d, i) => (
          <button key={d.date} type="button" aria-label={t('{0}: {1} workers', day(d.date), d.workers)} onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} onClick={() => setAt(i)} className="flex h-full flex-1 items-end">
            <motion.span className={clsx('block w-full rounded-t', d.workers ? 'bg-[#d94800]' : 'bg-line')} style={{ minHeight: 3 }} initial={{ height: 0 }} animate={{ height: `${(d.workers / max) * 92}%` }} transition={{ duration: 0.5, delay: i * 0.02 }} />
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[13px] text-mute"><span>{day(days[0].date)}</span><span>{t('Most:')} {max}</span><span>{day(days[days.length - 1].date)}</span></div>
    </div>
  )
}
