import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowLeft, ClipboardPaste, FileText, Pencil, Plus, Printer, ReceiptIndianRupee, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FormBody } from '../../forms/forms'
import { get, send } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { inr, longDay, qty, short, toPaise, today } from '../../lib/format'
import { rich, t, useT } from '../../lib/i18n'
import { parseItems } from '../../lib/paste'
import type { Contract, ContractItem, Party, ProjectDetail, RaBill } from '../../lib/types'
import { Button, Card, Choice, Empty, Field, Head, IconButton, Load, Meter, Sheet, Status, Tabs, useToast } from '../../ui/kit'
import { Stat } from '../../ui/parts'

type Kind = 'client' | 'sub'
/** The same sums as the server (Billing::split). The server's numbers are the ones that count. */
const split = (gross: number, c: { gst_rate: number; retention_rate: number; tds_rate: number }) => { const of = (r: number) => Math.round((gross * r) / 100); const [gst, retention, tds] = [of(c.gst_rate), of(c.retention_rate), of(c.tds_rate)]; return { gst, retention, tds, net: gross + gst - retention - tds } }

export function ContractsTab({ p }: { p: ProjectDetail }) {
  const t = useT()
  const { can, has } = useAuth()
  const kinds = [has('quotes') && can('income.view') && 'client', has('subcontracts') && can('finance.view') && 'sub'].filter(Boolean) as Kind[]
  const [params, setParams] = useSearchParams()
  const open = Number(params.get('open')) || null
  const setOpen = (id: number | null) => setParams(id ? { open: String(id) } : {}, { replace: !id })
  const [tab, setTab] = useState<Kind>(kinds[0])
  const [form, setForm] = useState<Kind | null>(null)
  const q = useQuery({ queryKey: ['project', p.id, 'contracts'], queryFn: () => get<Contract[]>(`/projects/${p.id}/contracts`), enabled: !!kinds.length })
  if (open) return <One p={p} id={open} onBack={() => setOpen(null)} />
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {kinds.length > 1 ? <Tabs value={tab} onChange={setTab} items={[{ id: 'client', label: t('Quotations') }, { id: 'sub', label: t('Work orders') }]} /> : <span />}
        {can('finance.record') && <Button icon={Plus} onClick={() => setForm(tab)}>{tab === 'client' ? t('New quotation') : t('New work order')}</Button>}
      </div>
      <Load q={q}>{(all) => { const list = all.filter((c) => c.kind === tab); return list.length ? <ul className="grid gap-3 md:grid-cols-2">{list.map((c) => (
        <li key={c.id}><button type="button" onClick={() => setOpen(c.id)} className="w-full rounded-card bg-white p-5 text-left shadow-card transition hover:shadow-lift">
          <span className="flex items-start justify-between gap-3"><span className="min-w-0"><b className="block font-semibold">{c.title}</b><span className="block text-[15px] text-mute">{[c.number, c.party?.name].filter(Boolean).join(', ')}</span></span><Status s={c.status === 'draft' ? 'unsent' : c.status} /></span>
          <span className="mt-4 mb-2 flex items-baseline justify-between gap-3"><b className="text-2xl font-semibold tabular-nums">{inr(c.total)}</b>{c.billed > 0 && <span className="text-[15px] text-mute">{t('{0} billed', short(c.billed))}</span>}</span>
          {['accepted', 'closed'].includes(c.status) && <Meter value={Math.round((c.billed / c.total) * 100)} className="h-2" label={t('Billed so far')} />}
        </button></li>))}</ul> : <Card><Empty icon={FileText} title={tab === 'client' ? t('No quotations yet') : t('No work orders yet')}>{tab === 'client' ? t('Write the items with rates once. When the client accepts, bill them by what is finished.') : t('Agree the rates with a contractor once. Then every bill is checked against the measured work.')}</Empty></Card> }}</Load>
      <Sheet open={!!form} onClose={() => setForm(null)} title={form === 'sub' ? t('New work order') : t('New quotation')}>{form && <ContractForm pid={p.id} kind={form} onDone={(id) => { setForm(null); setOpen(id) }} />}</Sheet>
    </div>
  )
}

function One({ p, id, onBack }: { p: ProjectDetail; id: number; onBack: () => void }) {
  const q = useQuery({ queryKey: ['project', p.id, 'contracts', id], queryFn: () => get<Contract>(`/projects/${p.id}/contracts/${id}`) })
  return <Load q={q}>{(c) => <Detail p={p} c={c} onBack={onBack} />}</Load>
}

const MOVES: Record<Kind, Record<string, [string, string, 'brand' | 'line' | 'bad', string?][]>> = {
  client: { draft: [['sent', 'Send to the client', 'brand'], ['cancelled', 'Cancel it', 'line', 'Cancel this? It cannot be opened again.']], sent: [['accepted', 'Client said yes', 'brand', 'Did the client agree to exactly this quotation?'], ['declined', 'Client said no', 'line'], ['draft', 'Take back and change', 'line']], declined: [['draft', 'Change and send again', 'brand'], ['cancelled', 'Cancel it', 'line', 'Cancel this? It cannot be opened again.']], accepted: [['closed', 'Close, nothing more to bill', 'line']], closed: [['accepted', 'Open again', 'line']] },
  sub: { draft: [['accepted', 'Confirm the work order', 'brand', 'Rates and quantities are fixed after this. Extra items can still be added.'], ['cancelled', 'Cancel it', 'line', 'Cancel this? It cannot be opened again.']], accepted: [['closed', 'Close, nothing more to bill', 'line']], closed: [['accepted', 'Open again', 'line']] },
}

function Detail({ p, c, onBack }: { p: ProjectDetail; c: Contract; onBack: () => void }) {
  const t = useT()
  const { can, user, has } = useAuth()
  const toast = useToast()
  const [sheet, setSheet] = useState<null | 'edit' | 'bill' | 'extra' | RaBill>(null)
  const client = c.kind === 'client'
  const write = can('finance.record')
  const items = c.items!
  const running = ['accepted', 'closed'].includes(c.status)
  const move = useMutation({ mutationFn: (to: string) => send('POST', `/projects/${p.id}/contracts/${c.id}/status`, { to }), onSuccess: () => toast(t('Saved')), onError: (e) => toast(e.message, 'bad') })
  const moves = (MOVES[c.kind][c.status] ?? []).filter(([to]) => client || to !== 'accepted' || c.status !== 'draft' || can('finance.approve'))
  return (
    <div className="grid gap-5">
      <div className="no-print flex flex-wrap items-center gap-2"><IconButton icon={ArrowLeft} label={t('Back')} onClick={onBack} /><span className="mr-auto"><Status s={c.status === 'draft' ? 'unsent' : c.status} /></span>
        {write && c.status === 'draft' && <Button small tone="line" icon={Pencil} onClick={() => setSheet('edit')}>{t('Change')}</Button>}
        {!client && c.status === 'accepted' && write && can('finance.approve') && <Button small tone="line" icon={Plus} onClick={() => setSheet('extra')}>{t('Extra work')}</Button>}
        <Button small tone="line" icon={Printer} onClick={() => print()}>{t('Print or save PDF')}</Button>
        {write && c.status === 'accepted' && <Button small tone="brand" icon={ReceiptIndianRupee} onClick={() => setSheet('bill')}>{client ? t('Bill finished work') : t('Enter their bill')}</Button>}</div>

      <div className={clsx('grid gap-5 lg:items-start print:block', running && 'lg:grid-cols-[1.7fr_1fr]')}>
        <Card className="p-5 md:p-8 print:border-0! print:p-0">
          <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="font-medium text-ember">{user!.business.name}</p>{user!.business.gstin && <p className="text-sm text-mute">GSTIN {user!.business.gstin}</p>}<h2 className="mt-3 text-2xl font-semibold tracking-tight">{c.title}</h2><p className="text-mute">{p.name}{p.location && `, ${p.location}`}</p></div>
            <div className="text-[15px] sm:text-right"><p className="font-semibold">{client ? t('Quotation') : t('Work order')} {c.number}</p><p className="text-mute">{longDay(c.created_at)}</p>{c.valid_until && <p className="text-mute">{t('Valid until {0}', longDay(c.valid_until))}</p>}{c.answered_at && c.status !== 'draft' && <p className="text-mute">{t('Answered on {0}', longDay(c.answered_at))}</p>}<p className="mt-2 font-medium">{c.party?.name ?? (client ? p.client_name : '')}</p>{c.party?.gstin && <p className="text-sm text-mute">GSTIN {c.party.gstin}</p>}</div></header>
          <Items items={items} running={running} />
          <Totals value={c.value} c={c} full={!client} />
          {c.terms && <section className="mt-6 border-t border-line pt-4"><h3 className="font-semibold">{t('Terms')}</h3><p className="mt-1 text-[15px] whitespace-pre-line">{c.terms}</p></section>}
        </Card>

        {running && <div className="no-print grid gap-5">
          <Card className="grid grid-cols-2 gap-5 p-6"><Stat label={t('Billed so far')} note={t('of {0}', short(c.total))}>{short(c.billed)}</Stat><Stat label={t('Held back')} note={c.retention_until ? t('until {0}', longDay(c.retention_until)) : c.retention_rate ? `${c.retention_rate}%` : t('Nothing is held back')}>{short(c.retained)}</Stat></Card>
          <Card className="p-6"><Head title={t('Running bills')} className="mb-1" />{c.bills!.length ? <ul className="divide-y divide-line">{c.bills!.map((b) => <li key={b.id}><button type="button" onClick={() => setSheet(b)} className="flex w-full items-center justify-between gap-3 py-3 text-left"><span><b className="block font-medium">RA {b.number}</b><span className="text-sm text-mute">{longDay(b.date)}</span></span><span className="grid justify-items-end gap-1"><b className={clsx('font-semibold tabular-nums', b.status === 'void' && 'text-mute line-through')}>{inr(b.net)}</b>{b.status !== 'approved' && <Status s={b.status} />}</span></button></li>)}</ul> : <p className="py-2 text-mute">{t('None yet.')}</p>}</Card>
        </div>}
      </div>
      {write && !!moves.length && <div className="no-print flex flex-wrap gap-2">{moves.map(([to, label, tone, ask]) => <Button key={to} tone={tone} disabled={move.isPending} onClick={() => { if (!ask || confirm(t(ask))) move.mutate(to) }}>{to === 'sent' && !has('portal') ? t('Mark as sent') : t(label)}</Button>)}</div>}
      {!client && c.status === 'draft' && !can('finance.approve') && <p className="text-[15px] text-mute">{t('Someone who approves bills has to confirm this.')}</p>}

      <Sheet open={!!sheet} onClose={() => setSheet(null)} title={sheet === 'edit' ? t('Change') : sheet === 'extra' ? t('Extra work') : sheet === 'bill' ? (client ? t('Bill finished work') : t('Enter their bill')) : sheet ? `RA ${sheet.number}, ${c.number}` : ''}>
        {sheet === 'edit' ? <ContractForm pid={p.id} kind={c.kind} c={c} onDone={() => setSheet(null)} /> : sheet === 'extra' ? <ExtraForm pid={p.id} c={c} onDone={() => setSheet(null)} /> : sheet === 'bill' ? <RaForm pid={p.id} c={c} onDone={() => setSheet(null)} /> : sheet && <RaBody pid={p.id} c={c} b={sheet} onDone={() => setSheet(null)} />}
      </Sheet>
    </div>
  )
}

export function Items({ items, running }: { items: (Omit<ContractItem, 'measured'> & { measured?: number })[]; running?: boolean }) {
  const t = useT()
  const sections = [...new Set(items.map((i) => i.section ?? ''))]
  let n = 0
  return (
    <div className="mt-6 grid gap-5">{sections.map((s) => { const rows = items.filter((i) => (i.section ?? '') === s); return (
      <section key={s}>{s && <h3 className="mb-1 flex justify-between gap-3 font-semibold"><span>{s}</span><span className="tabular-nums">{inr(rows.reduce((a, i) => a + i.amount, 0))}</span></h3>}
        <ul className="divide-y divide-line border-y border-line">{rows.map((i) => <li key={i.id} className="grid grid-cols-[1.75rem_1fr_auto] gap-x-2 py-2.5 text-[15px] break-inside-avoid"><span className="text-mute">{++n}</span><span className="min-w-0"><span className="block">{i.description}</span><span className="block text-mute tabular-nums">{qty(i.quantity)} {t(i.unit)} × {inr(i.rate)}{running && i.measured !== undefined && <span className={clsx('ml-2 font-medium', i.measured >= i.quantity ? 'text-good' : 'text-ember')}>{t('{0} billed', qty(i.measured))}</span>}</span></span><b className="font-semibold tabular-nums">{inr(i.amount)}</b></li>)}</ul></section>) })}</div>
  )
}

export function Totals({ value, c, full }: { value: number; c: { gst_rate: number; retention_rate?: number; tds_rate?: number }; full?: boolean }) {
  const t = useT()
  const s = split(value, { gst_rate: c.gst_rate, retention_rate: c.retention_rate ?? 0, tds_rate: c.tds_rate ?? 0 })
  const row = (k: string, v: number, big?: boolean) => <div className={clsx('flex justify-between gap-6', big && 'border-t border-line pt-2 text-xl font-semibold')}><dt className={big ? '' : 'text-mute'}>{k}</dt><dd className="tabular-nums">{inr(v)}</dd></div>
  return <dl className="mt-4 ml-auto grid max-w-sm gap-1.5">{row(t('Total of items'), value)}{c.gst_rate > 0 && row(t('GST {0}%', c.gst_rate), s.gst)}{row(t('Total'), value + s.gst, true)}
    {full && (s.retention > 0 || s.tds > 0) && <p className="mt-1 text-sm text-mute">{[s.retention > 0 && t('{0}% is held back from each bill.', c.retention_rate), s.tds > 0 && t('{0}% TDS is cut from each bill.', c.tds_rate)].filter(Boolean).join(' ')}</p>}</dl>
}

// ---- Writing the items ----
interface Line { section: string; description: string; unit: string; quantity: string; rate: string }
const UNITS = ['sq ft', 'sq m', 'cu m', 'brass', 'running ft', 'kg', 'tonnes', 'pcs', 'points', 'job', 'day']
const blank = (section = ''): Line => ({ section, description: '', unit: 'sq ft', quantity: '', rate: '' })
const amount = (l: Line) => Math.round((+l.quantity || 0) * toPaise(l.rate || 0))
const good = (ls: Line[]) => ls.length > 0 && ls.every((l) => l.description.trim() && l.unit.trim() && +l.quantity > 0 && l.rate !== '' && +l.rate >= 0) && ls.some((l) => amount(l) > 0)
const out = (ls: Line[]) => ls.map((l) => ({ section: l.section.trim() || null, description: l.description.trim(), unit: l.unit.trim(), quantity: +l.quantity, rate: toPaise(l.rate) }))

function Lines({ value, onChange }: { value: Line[]; onChange: (l: Line[]) => void }) {
  const [paste, setPaste] = useState<string | null>(null)
  const toast = useToast()
  const put = (i: number, part: Partial<Line>) => onChange(value.map((l, j) => (j === i ? { ...l, ...part } : l)))
  const found = paste ? parseItems(paste) : []
  return (
    <fieldset className="grid gap-3"><legend className="mb-2 text-[15px] font-medium">{t('Items')}</legend>
      <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
      {paste === null ? <Button tone="soft" icon={ClipboardPaste} onClick={() => setPaste('')}>{t('Paste from Excel')}</Button> : (
        <div className="grid gap-3 rounded-card bg-white p-4"><Field label={t('Paste the rows here')} hint={t('Copy four columns: work, unit, quantity, rate. A row with only a name starts a new section.')}><textarea className="field h-auto py-3 text-sm" rows={5} autoFocus value={paste} onChange={(e) => setPaste(e.target.value)} /></Field>
          <div className="flex gap-2"><Button small disabled={!found.length} onClick={() => { onChange([...value.filter((l) => l.description.trim()), ...found]); toast(t('{0} items added', found.length)); setPaste(null) }}>{t('Add {0} items', found.length)}</Button><Button small tone="line" onClick={() => setPaste(null)}>{t('Cancel')}</Button></div></div>)}
      {value.map((l, i) => (
        <div key={i} className="grid gap-2.5 rounded-card bg-white p-4">
          {(i === 0 || l.section !== value[i - 1].section) && <input className="field h-11 font-semibold" aria-label={t('Section, for example Civil work')} placeholder={t('Section, for example Civil work')} maxLength={80} value={l.section} onChange={(e) => { const was = l.section; let run = true; onChange(value.map((x, j) => { if (j < i) return x; if (x.section !== was) run = false; return run ? { ...x, section: e.target.value } : x })) }} />}
          <div className="flex gap-2"><textarea className="field h-auto min-h-13 resize-none py-3 field-sizing-content" rows={1} aria-label={t('Work')} placeholder={t('Work')} maxLength={500} value={l.description} onChange={(e) => put(i, { description: e.target.value })} /><IconButton icon={Trash2} label={t('Remove this item')} className="border-0" disabled={value.length === 1} onClick={() => onChange(value.filter((_, j) => j !== i))} /></div>
          <div className="grid grid-cols-3 gap-2"><input className="field px-3" type="number" inputMode="decimal" min="0" step="any" aria-label={t('Quantity')} placeholder={t('Quantity')} value={l.quantity} onChange={(e) => put(i, { quantity: e.target.value })} /><input className="field px-3" list="units" aria-label={t('Unit')} placeholder={t('Unit')} maxLength={20} value={l.unit} onChange={(e) => put(i, { unit: e.target.value })} /><input className="field px-3" type="number" inputMode="decimal" min="0" step="0.01" aria-label={t('Rate ₹')} placeholder={t('Rate ₹')} value={l.rate} onChange={(e) => put(i, { rate: e.target.value })} /></div>
          {amount(l) > 0 && <p className="text-right font-semibold tabular-nums">{inr(amount(l))}</p>}
        </div>))}
      <div className="flex flex-wrap gap-2"><Button small tone="line" icon={Plus} onClick={() => onChange([...value, blank(value.at(-1)?.section)])}>{t('Add an item')}</Button><Button small tone="line" onClick={() => onChange([...value, blank(t('New section'))])}>{t('New section')}</Button></div>
      <p className="flex justify-between text-lg"><span>{t('Total of items')}</span><b className="font-semibold tabular-nums">{inr(value.reduce((a, l) => a + amount(l), 0))}</b></p>
    </fieldset>
  )
}

function ContractForm({ pid, kind, c, onDone }: { pid: number; kind: Kind; c?: Contract; onDone: (id: number) => void }) {
  const toast = useToast()
  const client = kind === 'client'
  const parties = useQuery({ queryKey: ['parties'], queryFn: () => get<Party[]>('/parties') })
  const list = parties.data?.filter((x) => client ? x.type === 'client' : x.type !== 'client') ?? []
  const saved = JSON.parse(localStorage.getItem(`sv.terms.${kind}`) ?? '{}') as { terms?: string; gst?: string }
  const [f, set] = useState({ title: c?.title ?? '', party_id: c?.party?.id ?? 0, newName: '', terms: c ? c.terms ?? '' : saved.terms ?? '', gst: String(c?.gst_rate ?? saved.gst ?? 0), retention: String(c?.retention_rate ?? 0), tds: String(c?.tds_rate ?? 0), valid_until: c?.valid_until ?? (client && !c ? today(30) : ''), retention_until: c?.retention_until ?? '' })
  const [lines, setLines] = useState<Line[]>(c?.items?.map((i) => ({ section: i.section ?? '', description: i.description, unit: i.unit, quantity: String(i.quantity), rate: String(i.rate / 100) })) ?? [blank()])
  const m = useMutation({
    mutationFn: async () => {
      const party = f.party_id === -1 ? (await send<Party>('POST', '/parties', { name: f.newName.trim(), type: client ? 'client' : 'contractor' })).id : f.party_id
      if (party !== f.party_id) set((o) => ({ ...o, party_id: party })) // if the next step fails, trying again must not add them twice
      return send<Contract>(c ? 'PUT' : 'POST', `/projects/${pid}/contracts${c ? `/${c.id}` : ''}`, { kind, title: f.title, party_id: party || null, terms: f.terms || null, gst_rate: +f.gst || 0, retention_rate: +f.retention || 0, tds_rate: +f.tds || 0, valid_until: f.valid_until || null, retention_until: f.retention_until || null, items: out(lines) })
    },
    onSuccess: (r) => { localStorage.setItem(`sv.terms.${kind}`, JSON.stringify({ terms: f.terms, gst: f.gst })); toast(t('Saved as a draft')); onDone(r.id) }, onError: (e) => toast(e.message, 'bad'),
  })
  const pct = (k: 'gst' | 'retention' | 'tds', label: string) => <Field label={label}><input className="field px-3" type="number" inputMode="decimal" min="0" max="100" step="0.01" value={f[k]} onChange={(e) => set({ ...f, [k]: e.target.value })} /></Field>
  return (
    <FormBody onSubmit={() => m.mutate()} busy={m.isPending} label={t('Save draft')} disabled={!f.title.trim() || !good(lines) || (!client && !f.party_id) || (f.party_id === -1 && !f.newName.trim())}>
      <Field label={t('What is it for?')}><input className="field" required maxLength={160} placeholder={client ? t('Interior work, 3 BHK') : t('Brickwork, all floors')} value={f.title} onChange={(e) => set({ ...f, title: e.target.value })} /></Field>
      <Field label={client ? t('Client') : t('Contractor')}><select className="field" value={f.party_id} onChange={(e) => set({ ...f, party_id: +e.target.value })}><option value={0} disabled={!client}>{t(client ? 'Choose later' : 'Choose')}</option>{list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}<option value={-1}>{t('Someone new')}</option></select></Field>
      {f.party_id === -1 && <Field label={t('Their name')}><input className="field" required maxLength={120} value={f.newName} onChange={(e) => set({ ...f, newName: e.target.value })} /></Field>}
      <Lines value={lines} onChange={setLines} />
      <div className="grid grid-cols-3 gap-3">{pct('gst', 'GST %')}{pct('retention', t('Held back %'))}{pct('tds', 'TDS %')}</div>
      <p className="-mt-2 text-sm text-mute">{t('Held back is money kept until later against defects. Ask your accountant which GST and TDS rates apply.')}</p>
      {+f.retention > 0 && <Field label={t('Pay the held back money on')}><input type="date" className="field" value={f.retention_until} onChange={(e) => set({ ...f, retention_until: e.target.value })} /></Field>}
      {client && <Field label={t('Valid until')}><input type="date" className="field" value={f.valid_until} onChange={(e) => set({ ...f, valid_until: e.target.value })} /></Field>}
      <Field label={t('Terms')} hint={t('Remembered for the next one.')}><textarea className="field h-auto py-3" rows={4} maxLength={4000} value={f.terms} onChange={(e) => set({ ...f, terms: e.target.value })} /></Field>
    </FormBody>
  )
}

function ExtraForm({ pid, c, onDone }: { pid: number; c: Contract; onDone: () => void }) {
  const toast = useToast()
  const [lines, setLines] = useState([blank(t('Extra work'))])
  const m = useMutation({ mutationFn: () => send('POST', `/projects/${pid}/contracts/${c.id}/extra`, { items: out(lines) }), onSuccess: () => { toast(t('Saved')); onDone() }, onError: (e) => toast(e.message, 'bad') })
  return <FormBody onSubmit={() => m.mutate()} busy={m.isPending} label={t('Add to the work order')} disabled={!good(lines)}><Lines value={lines} onChange={setLines} /></FormBody>
}

/** Type how much is finished in total, as measured on site. The bill is only for what is new since the last one. */
function RaForm({ pid, c, onDone }: { pid: number; c: Contract; onDone: () => void }) {
  const toast = useToast()
  const { can } = useAuth()
  const left = (i: ContractItem) => +(i.quantity - i.measured).toFixed(3)
  const [how, setHow] = useState<'total' | 'new'>('total')
  const [v, setV] = useState<Record<number, string>>({})
  const [f, set] = useState({ date: today(), due_date: '', note: '' })
  const now = (i: ContractItem) => v[i.id] === undefined || v[i.id] === '' ? 0 : +(how === 'total' ? +v[i.id] - i.measured : +v[i.id]).toFixed(3)
  const bad = (i: ContractItem) => now(i) < 0 || now(i) > left(i)
  const rows = c.items!.filter((i) => left(i) > 0)
  const billed = rows.filter((i) => now(i) > 0)
  const gross = billed.reduce((a, i) => a + Math.round(now(i) * i.rate), 0)
  const s = split(gross, c)
  const m = useMutation({ mutationFn: () => send('POST', `/projects/${pid}/contracts/${c.id}/bills`, { date: f.date, due_date: f.due_date || null, note: f.note || null, items: billed.map((i) => ({ id: i.id, quantity: now(i) })) }), onSuccess: () => { toast(c.kind === 'sub' && !can('finance.approve') ? t('Sent for approval') : t('Bill made')); onDone() }, onError: (e) => toast(e.message, 'bad') })
  if (!rows.length) return <Empty icon={ReceiptIndianRupee} title={t('Everything is billed')}>{t('All quantities have been billed.')}</Empty>
  return (
    <FormBody onSubmit={() => m.mutate()} busy={m.isPending} label={s.net > 0 ? t('Make bill of {0}', inr(s.net)) : t('Make bill')} disabled={!gross || rows.some(bad)}>
      <Choice label={t('What will you type?')} value={how} onChange={(x) => { setHow(x); setV({}) }} items={[{ id: 'total', label: t('Finished till today') }, { id: 'new', label: t('Only the new work') }]} />
      <ul className="grid gap-3">{rows.map((i) => (
        <li key={i.id} className="rounded-card bg-white p-4"><label><span className="block font-medium">{i.description}</span><span className="mb-2 block text-[15px] text-mute">{t('{0} of {1} {2} billed before', qty(i.measured), qty(i.quantity), t(i.unit))}</span>
          <input className="field text-lg font-semibold" type="number" inputMode="decimal" step="any" min="0" value={v[i.id] ?? ''} placeholder={how === 'total' ? String(i.measured) : '0'} onChange={(e) => setV({ ...v, [i.id]: e.target.value })} /></label>
          {bad(i) ? <p role="alert" className="mt-1.5 text-sm font-medium text-bad">{now(i) < 0 ? t('Less than what is already billed') : t('Only {0} left', qty(left(i)))}</p> : now(i) > 0 ? <p className="mt-1.5 flex justify-between text-[15px]"><span className="text-mute">{t('Now {0} {1}', qty(now(i)), t(i.unit))}</span><b className="font-semibold tabular-nums">{inr(Math.round(now(i) * i.rate))}</b></p>
            : <button type="button" className="mt-1 min-h-9 text-[15px] font-medium text-ember" onClick={() => setV({ ...v, [i.id]: String(how === 'total' ? i.quantity : left(i)) })}>{t('All finished')}</button>}</li>))}</ul>
      {gross > 0 && <Sum gross={gross} s={s} client={c.kind === 'client'} />}
      <div className="grid grid-cols-2 gap-3"><Field label={t('Date')}><input type="date" className="field px-3" max={today()} required value={f.date} onChange={(e) => set({ ...f, date: e.target.value })} /></Field><Field label={t('Pay by')}><input type="date" className="field px-3" min={f.date} value={f.due_date} onChange={(e) => set({ ...f, due_date: e.target.value })} /></Field></div>
      <Field label={t('Note')}><input className="field" maxLength={200} value={f.note} onChange={(e) => set({ ...f, note: e.target.value })} /></Field>
    </FormBody>
  )
}

export function Sum({ gross, s, client }: { gross: number; s: { gst: number; retention: number; tds: number; net: number }; client: boolean }) {
  return <dl className="grid gap-1.5 rounded-card bg-white p-5">{([['Work done', gross], ['GST', s.gst], ['Held back', -s.retention], ['TDS', -s.tds]] as [string, number][]).filter(([, n]) => n).map(([k, n]) => <div key={k} className="flex justify-between"><dt className="text-mute">{t(k)}</dt><dd className="tabular-nums">{inr(n)}</dd></div>)}<div className="flex justify-between border-t border-line pt-2 text-lg font-semibold"><dt>{client ? t('Client pays now') : t('To pay now')}</dt><dd className="tabular-nums">{inr(s.net)}</dd></div></dl>
}

function RaBody({ pid, c, b, onDone }: { pid: number; c: Contract; b: RaBill; onDone: () => void }) {
  const toast = useToast()
  const { can } = useAuth()
  const [reason, setReason] = useState<string | null>(null)
  const m = useMutation({ mutationFn: () => send('POST', `/projects/${pid}/contracts/${c.id}/bills/${b.id}/void`, { reason }), onSuccess: () => { toast(t('Marked void')); onDone() }, onError: (e) => toast(e.message, 'bad') })
  return (
    <div className="grid gap-5">
      <div className="flex items-center justify-between gap-3"><p className="text-mute">{[longDay(b.date), b.creator, b.due_date && `${t('Pay by')} ${longDay(b.due_date)}`].filter(Boolean).join(', ')}</p><Status s={b.status} /></div>
      {b.void_reason && <p className="rounded-2xl bg-badbg px-4 py-3 text-bad">{rich('Void because: {0}', b.void_reason)}</p>}
      <ul className="divide-y divide-line rounded-card bg-white px-5">{b.items.map((x) => { const i = c.items!.find((y) => y.id === x.contract_item_id); return i && <li key={i.id} className="flex justify-between gap-4 py-3 text-[15px]"><span>{i.description}<span className="block text-mute tabular-nums">{qty(+x.quantity)} {t(i.unit)} × {inr(i.rate)}</span></span><b className="font-semibold tabular-nums">{inr(Math.round(+x.quantity * i.rate))}</b></li> })}</ul>
      <Sum gross={b.gross} s={b} client={c.kind === 'client'} />
      {b.note && <p>{b.note}</p>}
      <p className="text-[15px] text-mute">{t('Payments for this bill are recorded under Money.')}</p>
      {can('finance.record') && ['pending', 'approved'].includes(b.status) && (reason === null ? <Button tone="line" onClick={() => setReason('')}>{t('Entered by mistake')}</Button> : <form className="grid gap-3 rounded-card bg-white p-5" onSubmit={(e) => { e.preventDefault(); m.mutate() }}><Field label={t('Why is it wrong?')} hint={t('The entry stays in your records, crossed out, with this reason.')}><input className="field" required autoFocus maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></Field><Button type="submit" tone="bad" busy={m.isPending}>{t('Void this bill')}</Button></form>)}
    </div>
  )
}
