import clsx from 'clsx'
import { AnimatePresence, motion, useDragControls } from 'framer-motion'
import gsap from 'gsap'
import { AlertTriangle, Ban, Check, CheckCheck, Circle, Clock, Hourglass, LoaderCircle, Mic, PackageCheck, Truck, X, type LucideIcon } from 'lucide-react'
import { createContext, use, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ComponentProps, type ReactNode } from 'react'
import { t, speechLang, useT } from '../lib/i18n'
import { initials } from '../lib/format'

export const Card = ({ className, ...p }: ComponentProps<'section'>) => <section className={clsx('rounded-card bg-white shadow-card print-flat', className)} {...p} />

export function Head({ title, action, className }: { title: ReactNode; action?: ReactNode; className?: string }) {
  return <div className={clsx('flex min-h-11 items-center justify-between gap-3', className)}><h2 className="text-lg font-semibold tracking-tight">{title}</h2>{action}</div>
}

type Tone = 'ink' | 'brand' | 'soft' | 'line' | 'bad'
export function Button({ tone = 'ink', busy, icon: Icon, small, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; busy?: boolean; icon?: LucideIcon; small?: boolean }) {
  return (
    <button type="button" {...p} disabled={p.disabled || busy}
      className={clsx('inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition active:scale-[0.97] disabled:opacity-50',
        !children ? (small ? 'size-11' : 'size-13') : small ? 'h-11 px-4 text-[15px]' : 'h-13 px-6 text-base',
        { ink: 'bg-ink text-white hover:bg-black', brand: 'bg-[#d94800] text-white hover:bg-ember', soft: 'bg-peach text-ember hover:bg-[#ffdcc6]', line: 'border border-line bg-white hover:bg-sunk', bad: 'bg-badbg text-bad hover:bg-[#fbd6d3]' }[tone], className)}>
      {busy ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : Icon && <Icon className="size-5" aria-hidden />}
      {children}
    </button>
  )
}

export const IconButton = ({ icon: Icon, label, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) => (
  <button type="button" aria-label={label} title={label} {...p} className={clsx('grid size-11 shrink-0 place-items-center rounded-full border border-line bg-white transition hover:bg-sunk active:scale-95', className)}><Icon className="size-5" aria-hidden /></button>
)

/** Black pill slides between options, as in the reference screens. */
export function Tabs<T extends string>({ value, onChange, items, className }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; count?: number }[]; className?: string }) {
  const id = useId()
  return (
    <div role="tablist" className={clsx('no-bar flex gap-1 overflow-x-auto rounded-full bg-white p-1 shadow-card', className)}>
      {items.map((i) => (
        <button key={i.id} type="button" role="tab" aria-selected={value === i.id} onClick={() => onChange(i.id)}
          className={clsx('relative h-11 flex-1 rounded-full px-4 text-[15px] font-medium whitespace-nowrap transition-colors', value === i.id ? 'text-white' : 'text-mute hover:text-ink')}>
          {value === i.id && <motion.span layoutId={id} className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 480, damping: 40 }} />}
          <span className="relative">{t(i.label)}{i.count ? <span className="ml-1.5 opacity-70">{i.count}</span> : null}</span>
        </button>
      ))}
    </div>
  )
}

export function Choice<T extends string>({ value, onChange, items, label }: { value: T | null; onChange: (v: T) => void; items: { id: T; label: string }[]; label: string }) {
  return (
    <fieldset>
      <legend className="mb-2 text-[15px] font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {items.map((i) => (
          <button key={i.id} type="button" aria-pressed={value === i.id} onClick={() => onChange(i.id)}
            className={clsx('h-11 rounded-full border px-4 text-[15px] font-medium transition', value === i.id ? 'border-ink bg-ink text-white' : 'border-line bg-white hover:bg-sunk')}>{t(i.label)}</button>
        ))}
      </div>
    </fieldset>
  )
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-[15px] font-medium">{label}</span>
      {children}
      {hint && !error && <span className="mt-1.5 block text-sm text-mute">{hint}</span>}
      {error && <span role="alert" className="mt-1.5 block text-sm font-medium text-bad">{error}</span>}
    </label>
  )
}

/** Speech recognition is the browser's own and needs a connection. Where it is missing, the button is not shown. */
export function VoiceArea({ label, hint, value, onChange, rows = 3, required }: { label: string; hint?: string; value: string; onChange: (v: string) => void; rows?: number; required?: boolean }) {
  const t = useT()
  const [on, setOn] = useState(false)
  const rec = useRef<any>(null)
  const latest = useRef(value)
  latest.current = value
  const Speech = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition
  useEffect(() => () => rec.current?.abort(), [])

  function toggle() {
    if (on) return rec.current?.stop()
    const r = (rec.current = new Speech())
    r.lang = speechLang()
    r.continuous = true
    r.onresult = (e: any) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) onChange([latest.current.trim(), e.results[i][0].transcript.trim()].filter(Boolean).join(' ')) }
    r.onend = () => setOn(false)
    r.onerror = () => setOn(false)
    r.start()
    setOn(true)
  }
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-[15px] font-medium">{label}</label>
      <div className="relative">
        <textarea id={id} rows={rows} aria-describedby={hint && `${id}h`} required={required} value={value} onChange={(e) => onChange(e.target.value)} style={{ minHeight: `${rows * 1.5 + 1.75}rem` }} className={clsx('field h-auto max-h-64 resize-none py-3 field-sizing-content', Speech && 'pr-16')} />
        {Speech && (
          <button type="button" onClick={toggle} aria-pressed={on} aria-label={on ? t('Listening') : t('Tap the mic and speak')} title={t('Tap the mic and speak')}
            className={clsx('absolute grid size-11', rows === 1 ? 'top-1 right-1' : 'top-2.5 right-2.5', 'place-items-center rounded-full transition', on ? 'animate-pulse bg-brand text-white' : 'bg-peach text-ember')}><Mic className="size-5" aria-hidden /></button>
        )}
      </div>
      {hint && <p id={`${id}h`} className="mt-1.5 text-sm text-mute">{hint}</p>}
    </div>
  )
}

/** Bottom sheet on phones, side panel on laptops. Native <dialog> gives focus trapping and Escape. */
export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  return <AnimatePresence>{open && <SheetBody onClose={onClose} title={title} footer={footer}>{children}</SheetBody>}</AnimatePresence>
}
function SheetBody({ onClose, title, children, footer }: { onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const t = useT()
  const ref = useRef<HTMLDialogElement>(null)
  const drag = useDragControls()
  const wide = matchMedia('(min-width: 768px)').matches
  useLayoutEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    document.documentElement.style.overflow = 'hidden'
    return () => { document.documentElement.style.overflow = '' }
  }, [])
  return (
    <motion.dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }} className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-transparent backdrop:bg-transparent">
      <motion.div className="absolute inset-0 bg-[#2a1c12]/45" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.div
        className="absolute inset-x-0 bottom-0 flex max-h-[94dvh] flex-col rounded-t-[30px] bg-ground md:inset-y-3 md:right-3 md:left-auto md:max-h-none md:w-[480px] md:rounded-[30px]"
        initial={wide ? { x: '104%' } : { y: '100%' }} animate={{ x: 0, y: 0 }} exit={wide ? { x: '104%' } : { y: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 40 }}
        drag={wide ? false : 'y'} dragListener={false} dragControls={drag} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.7 }} onDragEnd={(_, i) => (i.offset.y > 130 || i.velocity.y > 700) && onClose()}>
        <header className="shrink-0 touch-none px-5 pt-2.5 pb-3 md:touch-auto md:px-6 md:pt-5" onPointerDown={(e) => !wide && drag.start(e)}>
          <div className="mx-auto mb-2 h-1.5 w-11 rounded-full bg-[#d9cfc5] md:hidden" />
          <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-semibold tracking-tight">{title}</h2><IconButton icon={X} label={t('Close')} onClick={onClose} onPointerDown={(e) => e.stopPropagation()} /></div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 md:px-6">{children}</div>
        {footer && <footer className="shrink-0 border-t border-line bg-ground px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] md:rounded-b-[30px] md:px-6">{footer}</footer>}
      </motion.div>
    </motion.dialog>
  )
}

const STATUS: Record<string, [string, string, LucideIcon]> = {
  todo: ['To do', 'bg-sunk text-mute', Circle], in_progress: ['In progress', 'bg-peach text-ember', Clock], waiting_material: ['Waiting for material', 'bg-warnbg text-warn', Hourglass], waiting_approval: ['Waiting for approval', 'bg-warnbg text-warn', Hourglass],
  blocked: ['Blocked', 'bg-badbg text-bad', Ban], done: ['Done', 'bg-goodbg text-good', Check], verified: ['Verified', 'bg-goodbg text-good', CheckCheck],
  pending: ['Waiting for approval', 'bg-warnbg text-warn', Hourglass], approved: ['Approved', 'bg-goodbg text-good', Check], rejected: ['Declined', 'bg-badbg text-bad', X], declined: ['Declined', 'bg-badbg text-bad', X],
  paid: ['Paid', 'bg-goodbg text-good', Check], part_paid: ['Part paid', 'bg-warnbg text-warn', Clock], unpaid: ['Unpaid', 'bg-sunk text-mute', Circle], overdue: ['Overdue', 'bg-badbg text-bad', AlertTriangle], void: ['Void', 'bg-sunk text-mute line-through', Ban],
  requested: ['Requested', 'bg-warnbg text-warn', Hourglass], ordered: ['Ordered', 'bg-peach text-ember', Truck], received: ['Received', 'bg-goodbg text-good', PackageCheck],
  open: ['Open', 'bg-badbg text-bad', AlertTriangle], fixed: ['Fixed, to be checked', 'bg-warnbg text-warn', Clock], closed: ['Closed', 'bg-goodbg text-good', CheckCheck], draft: ['Not approved', 'bg-sunk text-mute', Circle], unsent: ['Draft', 'bg-sunk text-mute', Circle],
  sent: ['Waiting for the client', 'bg-warnbg text-warn', Hourglass], accepted: ['Accepted', 'bg-goodbg text-good', Check], cancelled: ['Cancelled', 'bg-sunk text-mute line-through', Ban],
  new: ['New', 'bg-peach text-ember', Circle], visited: ['Site visited', 'bg-warnbg text-warn', Clock], quoted: ['Quoted', 'bg-warnbg text-warn', Hourglass], won: ['Won', 'bg-goodbg text-good', CheckCheck], lost: ['Lost', 'bg-sunk text-mute', X],
}
export const STATUS_LABEL = (s: string) => t(STATUS[s]?.[0] ?? s)
export function Status({ s }: { s: string }) {
  const t = useT()
  const [label, cls, Icon] = STATUS[s] ?? [s, 'bg-sunk text-mute', Circle]
  return <span className={clsx('inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium whitespace-nowrap', cls)}><Icon className="size-3.5" aria-hidden />{t(label)}</span>
}

const hue = ['#ffd9bf', '#ffe6b8', '#e7ddd3', '#ffcdb8', '#f3e0c8']
export const Avatar = ({ name, className }: { name: string; className?: string }) => <span aria-hidden className={clsx('grid size-11 shrink-0 place-items-center rounded-full text-sm font-semibold text-[#5a3014]', className)} style={{ background: hue[name.length % hue.length] }}>{initials(name)}</span>

/** Solid is done, hatching is still to do, the tick is where the plan says you should be. */
export function Meter({ value, plan, className, label }: { value: number; plan?: number; className?: string; label?: string }) {
  return (
    <div role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? t('Progress')} aria-valuetext={plan === undefined ? `${value}%` : t('{0}%, plan {1}%', value, plan)} className={clsx('relative h-3 rounded-full', className)}>
      <div className="absolute inset-0 overflow-hidden rounded-full bg-sunk hatch"><motion.div className="h-full rounded-full bg-linear-to-r from-amber to-brand" initial={{ width: 0 }} animate={{ width: `${Math.min(100, value)}%` }} transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }} /></div>
      {plan !== undefined && <span className="absolute -inset-y-1 w-0.5 rounded bg-ink" style={{ left: `calc(${Math.min(99.5, plan)}% - 1px)` }} />}
    </div>
  )
}

/** Counts up once. The final value is in the markup from the start, so nothing depends on the animation. */
export function Count({ value, format = String, className }: { value: number; format?: (n: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const from = useRef(0)
  useLayoutEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) return
    const o = { v: from.current }
    from.current = value
    const tw = gsap.to(o, { v: value, duration: 0.9, ease: 'power3.out', onUpdate: () => { if (ref.current) ref.current.textContent = format(Math.round(o.v)) }, onComplete: () => { if (ref.current) ref.current.textContent = format(value) } })
    return () => { tw.kill(); if (ref.current) ref.current.textContent = format(value) }
  }, [value])
  return <span ref={ref} className={clsx('tabular-nums', className)}>{format(value)}</span>
}

export const Empty = ({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) => (
  <div className="flex flex-col items-center gap-2 px-6 py-12 text-center"><span className="mb-1 grid size-14 place-items-center rounded-2xl bg-peach text-ember"><Icon className="size-7" aria-hidden /></span><p className="font-semibold">{title}</p>{children && <div className="max-w-sm text-[15px] text-mute">{children}</div>}</div>
)

export const Skeleton = ({ rows = 3 }: { rows?: number }) => <div role="status" aria-label={t('Loading')} className="grid gap-4">{Array.from({ length: rows }, (_, i) => <div key={i} className="h-32 animate-pulse rounded-card bg-white/70" />)}</div>

export function Problem({ error, retry }: { error: Error; retry: () => void }) {
  return <Card className="p-2"><Empty icon={AlertTriangle} title={t('This could not be loaded')}><p className="mb-4">{error.message}</p><Button small onClick={retry}>{t('Try again')}</Button></Empty></Card>
}

/** Loading, error and data in one place, so no screen forgets one. */
export function Load<T>({ q, children, rows }: { q: { data?: T; error: Error | null; refetch: () => unknown }; children: (d: T) => ReactNode; rows?: number }) {
  if (q.data !== undefined) return <>{children(q.data)}</>
  if (q.error) return <Problem error={q.error} retry={q.refetch} />
  return <Skeleton rows={rows} />
}

// ---- Toasts ----
interface Toast { id: number; text: string; tone: 'ok' | 'wait' | 'bad' }
const ToastCtx = createContext<(text: string, tone?: Toast['tone']) => void>(() => {})
export const useToast = () => use(ToastCtx)
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([])
  const box = useRef<HTMLDivElement>(null)
  const n = useRef(0)
  const push = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = ++n.current
    setList((l) => [...l.slice(-2), { id, text, tone }])
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), tone === 'ok' ? 3200 : 5500)
  }, [])
  // A popover sits in the top layer, above any open sheet.
  useEffect(() => { const b = box.current; if (b && list.length) { if (b.matches(':popover-open')) b.hidePopover(); b.showPopover() } }, [list.length])
  return (
    <ToastCtx value={push}>
      {children}
      <div ref={box} popover="manual" aria-live="polite" className="fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] mx-auto grid w-fit max-w-[92vw] justify-items-center gap-2 bg-transparent p-1">
        <AnimatePresence>
          {list.map((x) => (
            <motion.div key={x.id} layout initial={{ y: -30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0, scale: 0.95 }} className={clsx('flex items-center gap-2.5 rounded-full py-3 pr-5 pl-4 text-[15px] font-medium shadow-lift', x.tone === 'bad' ? 'bg-bad text-white' : 'bg-ink text-white')}>
              {x.tone === 'ok' ? <Check className="size-5 shrink-0 text-[#6fdc9c]" /> : x.tone === 'wait' ? <Clock className="size-5 shrink-0 text-amber" /> : <AlertTriangle className="size-5 shrink-0" />}{x.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx>
  )
}
