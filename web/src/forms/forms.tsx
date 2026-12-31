import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { Camera, ChevronDown, FileText, ScanText, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { get, send, shrink, submit } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { Outbox } from '../lib/db'
import { day, daysUntil, inr, qty, toPaise, today } from '../lib/format'
import { t, useT } from '../lib/i18n'
import { hint, useSuggest, type Hint, type Start } from '../lib/suggest'
import type { BillRead, Balance, CashDesk, MatRequest, Material, Party, Project } from '../lib/types'
import { Chips, FillButton } from '../ui/Chips'
import { Button, Choice, Field, useToast, VoiceArea } from '../ui/kit'

export interface FormProps { project: Project; onDone: () => void; start?: Start }

/** Adds a sentence to what is already written. */
export const addLine = (text: string, line: string) => { const a = text.trim(); return a ? `${/[.!?।]$/.test(a) ? a : `${a}.`} ${line}` : line }
type Entry = Pick<Outbox, 'method' | 'path' | 'label' | 'json' | 'form'>

/** Sends one or more field entries and says honestly whether they were sent or only saved on the phone. */
export function useFieldEntry(onDone: () => void) {
  const toast = useToast()
  const t = useT()
  return useMutation({
    mutationFn: async (entries: Entry[]) => { let queued = false; for (const e of entries) queued = (await submit(e)).queued || queued; return queued },
    onSuccess: (queued) => { toast(queued ? t('Saved on this phone. It will send when you have signal.') : t('Sent'), queued ? 'wait' : 'ok'); navigator.vibrate?.(30); onDone() },
    onError: (e) => toast(e.message, 'bad'),
  })
}

export const FormBody = ({ onSubmit, children, busy, label, disabled }: { onSubmit: () => void; children: ReactNode; busy: boolean; label: string; disabled?: boolean }) => (
  <form className="grid gap-5" onSubmit={(e: FormEvent) => { e.preventDefault(); if (!busy) onSubmit() }}>
    {children}
    <div className="sticky -bottom-5 -mx-5 bg-ground px-5 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))]"><Button type="submit" tone="brand" busy={busy} disabled={disabled} className="w-full">{label}</Button></div>
  </form>
)

function usePreviews(files: File[]) {
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files])
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls])
  return urls
}

export function PhotoPicker({ files, onChange }: { files: File[]; onChange: (f: File[]) => void }) {
  const t = useT()
  const urls = usePreviews(files)
  return (
    <div className="grid grid-cols-3 gap-2.5">
      {files.map((_, i) => <div key={urls[i]} className="relative aspect-square overflow-hidden rounded-2xl"><img src={urls[i]} alt={t('Photo {0}', i + 1)} className="size-full object-cover" /><button type="button" aria-label={t('Remove photo {0}', i + 1)} onClick={() => onChange(files.filter((__, j) => j !== i))} className="absolute top-1 right-1 grid size-9 place-items-center rounded-full bg-ink/75 text-white"><X className="size-4" /></button></div>)}
      <label className={clsx('grid cursor-pointer place-content-center justify-items-center gap-1.5 rounded-2xl border-2 border-dashed border-[#e3b596] bg-peach/60 text-center text-sm font-medium text-ember focus-within:outline-3 focus-within:outline-brand', files.length ? 'aspect-square' : 'col-span-3 h-28')}>
        <Camera className="size-7" aria-hidden /><span className="px-2">{files.length ? '+' : t('Take or choose photos')}</span>
        <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { onChange([...files, ...Array.from(e.target.files ?? [])].slice(0, 12)); e.target.value = '' }} />
      </label>
    </div>
  )
}

const photoEntries = (p: Project, blobs: Blob[], date: string, caption: string): Entry[] => blobs.map((b, i) => ({
  method: 'POST', path: `/projects/${p.id}/photos`, label: t('Photo {0}, {1}', i + 1, p.name),
  form: [['photo', b, 'photo.jpg'], ['taken_on', date], ...(caption ? [['caption', caption] as [string, string]] : [])],
}))

export function ReportForm({ project, onDone, start }: FormProps) {
  const t = useT()
  const s = useSuggest(project.id)?.report
  const [f, set] = useState({ date: today(), weather: 'clear' as 'clear' | 'cloudy' | 'rain' | 'hot', work_done: start?.text ?? '', work_ongoing: '', blockers: '', next_plan: '', safety_incident: false })
  const [files, setFiles] = useState<File[]>([])
  const [more, setMore] = useState(false)
  const up = (k: keyof typeof f) => (v: string) => set((s) => ({ ...s, [k]: v }))
  const m = useFieldEntry(onDone)
  type Part = 'work_done' | 'work_ongoing' | 'blockers' | 'next_plan'
  // Suggestions are about today. A report for another date starts empty.
  const left = (k: Part, list: Hint[] = []) => (f.date === today() ? list : []).map(hint).filter((x, i, all) => !f[k].includes(x) && all.indexOf(x) === i)
  const add = (k: Part) => (line: string) => set((o) => ({ ...o, [k]: addLine(o[k], line) }))
  const chips = (k: Part, list?: Hint[], label?: string) => <Chips label={label} items={left(k, list).map((x) => ({ key: x, text: x }))} onPick={add(k)} />
  const facts = s ? ([['work_done', s.done], ['work_ongoing', s.ongoing], ['blockers', s.blockers], ['next_plan', s.next]] as [Part, Hint[]][]) : []
  const ready = facts.reduce((n, [k, l]) => n + left(k, l).length, 0)
  const fill = () => { facts.forEach(([k, l]) => left(k, l).forEach(add(k))); setMore(true) }
  const filled = useRef(false)
  useEffect(() => { if (start?.fill && s && !filled.current) { filled.current = true; fill() } }, [s])
  const save = async () => m.mutate([{ method: 'POST', path: `/projects/${project.id}/reports`, label: t('Daily report, {0}', project.name), json: f }, ...photoEntries(project, await Promise.all(files.map((x) => shrink(x))), f.date, '')])
  return (
    <FormBody onSubmit={save} busy={m.isPending} label={t('Send report')} disabled={!f.work_done.trim()}>
      {ready > 0 && <FillButton title={t('Fill what we know')} note={t('Tasks, deliveries and problems from today')} onClick={fill} />}
      <VoiceArea label={t('What was finished today?')} value={f.work_done} onChange={up('work_done')} rows={4} required />
      {chips('work_done', s?.planned, s?.planned_on ? t('Planned on {0}. Tap what got finished.', day(s.planned_on)) : undefined)}
      <PhotoPicker files={files} onChange={setFiles} />
      <VoiceArea label={t('Is anything stopping work?')} value={f.blockers} onChange={up('blockers')} rows={2} />
      {chips('blockers', s?.blockers)}
      <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="flex h-11 items-center gap-2 justify-self-start font-medium text-ember"><ChevronDown className={clsx('size-5 transition', more && 'rotate-180')} aria-hidden />{t('Add details')}</button>
      {more && <>
        <VoiceArea label={t('What is still going on?')} value={f.work_ongoing} onChange={up('work_ongoing')} rows={2} />
        {chips('work_ongoing', s?.ongoing)}
        <VoiceArea label={t('Plan for tomorrow')} value={f.next_plan} onChange={up('next_plan')} rows={2} />
        {chips('next_plan', s?.next)}
        <Choice label={t('Weather')} value={f.weather} onChange={up('weather')} items={[{ id: 'clear', label: t('Clear') }, { id: 'cloudy', label: t('Cloudy') }, { id: 'rain', label: t('Rain') }, { id: 'hot', label: t('Hot') }]} />
        <Field label={t('Date')}><input type="date" className="field" max={today()} value={f.date} onChange={(e) => up('date')(e.target.value)} required /></Field>
        <label className="flex min-h-12 items-center gap-3"><input type="checkbox" className="size-6 accent-[#d94800]" checked={f.safety_incident} onChange={(e) => set({ ...f, safety_incident: e.target.checked })} />{t('Someone was hurt or nearly hurt')}</label>
      </>}
    </FormBody>
  )
}

export function PhotosForm({ project, onDone }: FormProps) {
  const t = useT()
  const [files, setFiles] = useState<File[]>([])
  const [caption, setCaption] = useState('')
  const m = useFieldEntry(onDone)
  const save = async () => m.mutate(photoEntries(project, await Promise.all(files.map((x) => shrink(x))), today(), caption.trim()))
  return (
    <FormBody onSubmit={save} busy={m.isPending} label={t('Send')} disabled={!files.length}>
      <PhotoPicker files={files} onChange={setFiles} />
      <Field label={t('Caption')}><input className="field" value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={200} /></Field>
    </FormBody>
  )
}

export function MaterialForm({ project, onDone, start }: FormProps) {
  const t = useT()
  const s = useSuggest(project.id)?.materials
  const mats = useQuery({ queryKey: ['catalogue'], queryFn: () => get<Material[]>('/materials') })
  const stock = useQuery({ queryKey: ['project', project.id, 'materials'], queryFn: () => get<{ balances: Balance[]; requests: MatRequest[] }>(`/projects/${project.id}/materials`) })
  const [f, set] = useState({ material_id: start?.material_id ?? 0, quantity: start?.quantity ? String(start.quantity) : '', needed_by: today(2), note: '' })
  const usual = s?.usual[f.material_id]
  const m = useFieldEntry(onDone)
  const mat = mats.data?.find((x) => x.id === f.material_id)
  const have = stock.data?.balances.find((b) => b.material_id === f.material_id)?.balance ?? 0
  const open = stock.data?.requests.find((r) => r.material_id === f.material_id && ['requested', 'approved', 'ordered'].includes(r.status))
  return (
    <FormBody busy={m.isPending} label={t('Send request')} disabled={!mat || !(+f.quantity > 0)}
      onSubmit={() => m.mutate([{ method: 'POST', path: `/projects/${project.id}/material-requests`, label: `${f.quantity} ${t(mat!.unit)} ${mat!.name}, ${project.name}`, json: { ...f, quantity: +f.quantity, needed_by: f.needed_by || null } }])}>
      {!mat && <Chips label={t('You may need')} items={(s?.now ?? []).map((x) => ({ key: String(x.material_id), text: `${qty(x.quantity)} ${t(x.unit)} ${x.name}`, note: hint(x.why) }))} onPick={(k) => { const x = s!.now.find((y) => y.material_id === +k)!; set({ ...f, material_id: x.material_id, quantity: String(x.quantity) }) }} />}
      <Field label={t('Material')} hint={mat && `${t('In stock here')}: ${qty(have)} ${t(mat.unit)}`}>
        <select className="field" required value={f.material_id || ''} onChange={(e) => set({ ...f, material_id: +e.target.value })}><option value="" disabled>{mats.data ? '' : '...'}</option>{mats.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      </Field>
      {open && mat && <p className="rounded-2xl bg-warnbg px-4 py-3 text-[15px] text-warn">{t('{0} is already on its way through for this site ({1}). Send another only if you need more.', `${qty(open.quantity)} ${t(mat.unit)}`, t(open.status[0].toUpperCase() + open.status.slice(1)))}</p>}
      <Field label={`${t('How much?')}${mat ? ` (${t(mat.unit)})` : ''}`}><input className="field text-xl font-semibold" type="number" inputMode="decimal" min="0.01" step="0.01" required value={f.quantity} onChange={(e) => set({ ...f, quantity: e.target.value })} /></Field>
      {mat && !!usual && +f.quantity !== usual && <Chips items={[{ key: 'usual', text: t('Same as last time: {0} {1}', qty(usual), t(mat.unit)) }]} onPick={() => set({ ...f, quantity: String(usual) })} />}
      <Field label={t('Needed by')}><input type="date" className="field" min={today()} value={f.needed_by} onChange={(e) => set({ ...f, needed_by: e.target.value })} /></Field>
      <Field label={t('Note')}><input className="field" maxLength={200} value={f.note} onChange={(e) => set({ ...f, note: e.target.value })} /></Field>
    </FormBody>
  )
}

export function IssueForm({ project, onDone, start }: FormProps) {
  const t = useT()
  const [f, set] = useState({ title: start?.text?.slice(0, 160) ?? '', description: '', kind: 'quality', severity: 'medium' })
  const [files, setFiles] = useState<File[]>([])
  const m = useFieldEntry(onDone)
  const save = async () => {
    const form: [string, string | Blob, string?][] = Object.entries(f).filter(([, v]) => v) as [string, string][]
    if (files[0]) form.push(['photo', await shrink(files[0]), 'photo.jpg'])
    m.mutate([{ method: 'POST', path: `/projects/${project.id}/issues`, label: t('Issue: {0}', f.title), form }])
  }
  return (
    <FormBody onSubmit={save} busy={m.isPending} label={t('Send issue')} disabled={!f.title.trim()}>
      <VoiceArea label={t('What is wrong?')} value={f.title} onChange={(v) => set((s) => ({ ...s, title: v.slice(0, 160) }))} rows={2} required />
      <PhotoPicker files={files} onChange={(x) => setFiles(x.slice(-1))} />
      <Choice label={t('What kind?')} value={f.kind} onChange={(v) => set({ ...f, kind: v })} items={['quality', 'safety', 'delay', 'design', 'other'].map((k) => ({ id: k, label: t(k[0].toUpperCase() + k.slice(1)) }))} />
      <Choice label={t('How serious?')} value={f.severity} onChange={(v) => set({ ...f, severity: v })} items={[{ id: 'low', label: t('Low') }, { id: 'medium', label: t('Medium') }, { id: 'high', label: t('High') }]} />
      <VoiceArea label={t('More detail')} value={f.description} onChange={(v) => set((s) => ({ ...s, description: v }))} rows={2} />
    </FormBody>
  )
}

export const COSTS = ['Materials', 'Contractor', 'Machinery', 'Transport', 'Fuel', 'Site expense', 'Electricity and water', 'Permits', 'Office']
export const METHODS = [{ id: 'cash', label: 'Cash' }, { id: 'upi', label: 'UPI' }, { id: 'bank', label: 'Bank' }, { id: 'cheque', label: 'Cheque' }] as const

export function BillForm({ project, onDone, income, start }: FormProps & { income?: boolean }) {
  const t = useT()
  const s = useSuggest(project.id)?.bills
  const { can, has, user } = useAuth()
  const [cash, setCash] = useState(start?.cash ? user!.id : 0)
  const holders = useQuery({ queryKey: ['cash'], queryFn: () => get<CashDesk>('/cash'), enabled: !!cash })
  const [f, set] = useState({ amount: start?.amount ? String(start.amount / 100) : '', category: income ? 'Milestone' : start?.category || localStorage.getItem('sv.cost') || 'Site expense', party_id: start?.party_id ? String(start.party_id) : '', description: start?.description ?? '', date: today(), due_date: '', method: start?.paid ?? 'upi' as string })
  const [paid, setPaid] = useState(!!start?.paid)
  const [bill, setBill] = useState<File | null>(null)
  const parties = useQuery({ queryKey: ['parties'], queryFn: () => get<Party[]>('/parties'), enabled: can('finance.view', 'expense.submit') })
  const list = parties.data?.filter((p) => (p.type === 'client') === !!income) ?? []
  const direct = income || can('finance.approve')
  // The kind of cost this person is usually paid for. Changing the category by hand still works.
  const kind = (id: string) => s?.party_category[+id]
  const known = useRef(!!start?.category)
  useEffect(() => { if (start?.party_id && s && !known.current) { known.current = true; const c = kind(String(start.party_id)); if (c) set((o) => ({ ...o, category: c })) } }, [s])
  const twin = !income && f.party_id ? s?.recent.find((b) => b.party_id === +f.party_id && b.amount === toPaise(f.amount) && Math.abs(daysUntil(b.date) - daysUntil(f.date)) <= 45) : undefined
  const m = useFieldEntry(onDone)

  // ---- Reading the photo ----
  const canRead = !income && !!user?.bill_reading
  type Key = keyof typeof f
  // What the person filled in themselves always wins over what was read.
  const typed = useRef(new Set<Key>(start ? (['amount', 'category', 'party_id', 'description'] as Key[]).filter((k) => start[k as 'amount']) : []))
  const type = (part: Partial<typeof f>) => { Object.keys(part).forEach((k) => typed.current.add(k as Key)); set((o) => ({ ...o, ...part })) }
  const [read, setRead] = useState<BillRead | null>(null)
  const [checked, setChecked] = useState(false)
  const [src] = usePreviews(useMemo(() => (canRead && bill ? [bill] : []), [canRead, bill]))
  const reading = useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData()
      body.append('bill', await shrink(file, 2400), file.name)
      return { file, r: await send<BillRead>('POST', `/projects/${project.id}/bills/read`, body) }
    },
    onSuccess: ({ file, r }) => {
      if (file !== latest.current) return // another photo was chosen meanwhile
      const known = r.party_id && list.some((p) => p.id === r.party_id) ? String(r.party_id) : ''
      const found: Partial<typeof f> = {
        amount: r.amount ? String(r.amount / 100) : '', category: (known && kind(known)) || r.category || '', party_id: known, date: r.date ?? '', due_date: r.due_date ?? '',
        description: [!known && r.supplier, r.bill_no && t('Bill no. {0}', r.bill_no), r.items].filter(Boolean).join(', ').slice(0, 200),
      }
      set((o) => ({ ...o, ...Object.fromEntries(Object.entries(found).filter(([k, v]) => v && !typed.current.has(k as Key))) }))
      setRead(r)
      setChecked(false)
    },
  })
  const latest = useRef<File | null>(null)
  const choose = (file: File | null) => { latest.current = file; setBill(file); setRead(null); setChecked(false); reading.reset() }
  /** Under each box: where the value came from, and what to look at again. */
  const note = (field: string, value: string | null | undefined, mine: boolean) => {
    if (!read) return undefined
    const warn = (x: string) => <span className="font-medium text-warn">{x}</span>
    if (!value) return mine ? undefined : warn(t('Not found on the bill. Please fill it in.'))
    if (mine) return warn(t('Read from the photo: {0}', value))
    return read.unsure.includes(field) ? warn(t('Hard to read. Please check this.')) : t('Read from the bill')
  }
  const billPicker = (
    <div className="grid gap-3">
      <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-[#e3b596] bg-peach/60 px-4 font-medium text-ember focus-within:outline-3 focus-within:outline-brand">
        <FileText className="size-6 shrink-0" aria-hidden /><span className="truncate">{bill?.name ?? `${t('Photo of the bill')} / PDF`}</span><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" onChange={(e) => choose(e.target.files?.[0] ?? null)} />
      </label>
      {canRead && bill && <>
        {bill.type === 'application/pdf' ? <a href={src} target="_blank" rel="noreferrer" className="font-medium text-ember underline">{t('Open the bill')}</a>
          : <a href={src} target="_blank" rel="noreferrer" aria-label={t('Open the bill')} className="block overflow-hidden rounded-2xl bg-sunk"><img src={src} alt={t('Photo of the bill')} className="mx-auto max-h-64 object-contain" /></a>}
        {!read && <Button type="button" icon={ScanText} busy={reading.isPending} onClick={() => reading.mutate(bill)}>{reading.isPending ? t('Reading the bill') : t('Fill the form from this photo')}</Button>}
        {reading.error && <p role="alert" className="rounded-2xl bg-warnbg px-4 py-3 text-[15px] text-warn">{reading.error.message}</p>}
        {read && <p role="status" className="rounded-2xl bg-sunk px-4 py-3 text-[15px]">{t('The form is filled from the photo. It can be wrong, so check each box against the bill.')}</p>}
      </>}
    </div>
  )

  const save = () => {
    const amount = toPaise(f.amount)
    localStorage.setItem('sv.cost', income ? 'Site expense' : f.category)
    const form: [string, string | Blob, string?][] = [['type', income ? 'income' : 'expense'], ['amount', String(amount)], ['category', f.category], ['date', f.date]]
    if (f.party_id) form.push(['party_id', f.party_id])
    if (f.description) form.push(['description', f.description])
    if (f.due_date) form.push(['due_date', f.due_date])
    if (cash) form.push(['cash_by', String(cash)])
    if (paid && direct && !cash) form.push(['paid_amount', String(amount)], ['method', f.method])
    // Sent exactly as photographed. A bill nobody can read is no use to an accountant.
    if (bill) form.push(['bill', bill, bill.name])
    m.mutate([{ method: 'POST', path: `/projects/${project.id}/transactions`, label: `${t(f.category)} ${inr(amount)}, ${project.name}`, form }])
  }
  return (
    <FormBody onSubmit={save} busy={m.isPending} label={income ? t('Save client bill') : t('Save bill')} disabled={!(+f.amount > 0) || (!!read && !checked) || reading.isPending}>
      {canRead && billPicker}
      {!income && !bill && !f.amount && !f.party_id && <Chips label={t('Add one like before')} items={(s?.regular ?? []).map((b, i) => ({ key: String(i), text: `${b.party ?? b.description ?? t(b.category)}, ${inr(b.amount)}`, note: `${t(b.category)}, ${day(b.last)}` }))}
        onPick={(k) => { const b = s!.regular[+k]; type({ amount: String(b.amount / 100), category: b.category, party_id: b.party_id ? String(b.party_id) : '', description: b.description ?? '' }) }} />}
      <Field label={t('Amount')} hint={note('total', read?.amount ? inr(read.amount) : null, typed.current.has('amount') && toPaise(f.amount) !== read?.amount)}>
        <span className="relative block"><span className="absolute top-1/2 left-4 -translate-y-1/2 text-2xl font-semibold text-mute" aria-hidden>₹</span><input className="field h-16 pl-10 text-3xl font-semibold" type="number" inputMode="decimal" min="0.01" step="0.01" required value={f.amount} onChange={(e) => type({ amount: e.target.value })} /></span>
      </Field>
      {twin && <p role="status" className="rounded-2xl bg-warnbg px-4 py-3 text-[15px] text-warn">{t('{0} is the same amount for the same person, dated {1}. Send this only if it is a new bill.', twin.voucher_no, day(twin.date))}</p>}
      {!income && <Choice label={t('Category')} value={f.category} onChange={(v) => type({ category: v })} items={COSTS.map((c) => ({ id: c, label: c }))} />}
      <Field label={income ? t('Client') : t('Paid to')} hint={note('supplier', read?.supplier, !!read && String(read.party_id ?? '') !== f.party_id || (!!read && !read.party_id))}><select className="field" value={f.party_id} onChange={(e) => { type({ party_id: e.target.value }); const c = !income && kind(e.target.value); if (c) set((o) => ({ ...o, category: c })) }}><option value="">{income ? t('Choose the client') : t('Not in the list')}</option>{list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field label={income ? t('What is this bill for?') : t('Note')}><input className="field" maxLength={200} placeholder={income ? t('Second slab complete') : ''} value={f.description} onChange={(e) => type({ description: e.target.value })} /></Field>
      {!canRead && billPicker}
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('Date')} hint={note('date', read?.date && day(read.date), typed.current.has('date') && read?.date !== f.date)}><input type="date" className="field px-3" max={today()} required value={f.date} onChange={(e) => type({ date: e.target.value })} /></Field>
        <Field label={t('Pay by')} hint={read?.due_date ? note('due_date', day(read.due_date), read.due_date !== f.due_date) : undefined}><input type="date" className="field px-3" min={f.date} value={f.due_date} onChange={(e) => type({ due_date: e.target.value })} /></Field>
      </div>
      {!income && has('petty_cash') && <>
        <label className="flex min-h-12 items-center gap-3"><input type="checkbox" className="size-6 accent-[#d94800]" checked={!!cash} onChange={(e) => setCash(e.target.checked ? user!.id : 0)} />{t('Paid from site cash')}</label>
        {!!cash && can('finance.record') && holders.data && <Field label={t('Whose cash?')}><select className="field" value={cash} onChange={(e) => setCash(+e.target.value)}>{holders.data.people.filter((p) => p.is_active || p.id === cash).map((p) => <option key={p.id} value={p.id}>{p.id === user!.id ? t('Mine') : p.name}</option>)}</select></Field>}
        {!!cash && holders.data && (() => { const b = holders.data.people.find((p) => p.id === cash)?.balance ?? 0; return <p className="rounded-2xl bg-sunk px-4 py-3 text-[15px]">{t('Left after this bill: {0}', inr(b - toPaise(f.amount || 0)))}</p> })()}
      </>}
      {direct ? !cash && <>
        <label className="flex min-h-12 items-center gap-3"><input type="checkbox" className="size-6 accent-[#d94800]" checked={paid} onChange={(e) => setPaid(e.target.checked)} />{income ? t('The client has already paid this') : t('I have already paid this')}</label>
        {paid && <Choice label={t('How?')} value={f.method} onChange={(v) => set({ ...f, method: v })} items={[...METHODS]} />}
      </> : <p className="rounded-2xl bg-sunk px-4 py-3 text-[15px] text-mute">{t('This goes for approval. It counts as a cost only after it is approved.')}</p>}
      {read && <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl bg-peach px-4 py-3 font-medium"><input type="checkbox" className="size-6 shrink-0 accent-[#d94800]" checked={checked} onChange={(e) => setChecked(e.target.checked)} />{t('I have checked the amount, date and name against the bill')}</label>}
    </FormBody>
  )
}
