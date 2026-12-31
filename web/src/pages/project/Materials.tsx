import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { Download, Package, Plus, Shuffle } from 'lucide-react'
import { useState } from 'react'
import { ActionSheet } from '../../forms/QuickAdd'
import { FormBody, useFieldEntry } from '../../forms/forms'
import { download, get, send } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { day, inr, longDay, qty, toPaise, today } from '../../lib/format'
import { t, useT } from '../../lib/i18n'
import type { Balance, MatRequest, Material, Party, Project, ProjectDetail } from '../../lib/types'
import { Button, Card, Choice, Empty, Field, Head, Load, Sheet, Status, useToast } from '../../ui/kit'
import { Checks } from '../../ui/Checks'

interface Move { id: number; type: string; quantity: number; date: string; note: string | null; material: Material; user?: { name: string } }
const MOVE: Record<string, string> = { receipt: 'Received', issue: 'Used', return: 'Returned', damage: 'Damaged', transfer: 'Moved', adjust: 'Count corrected' }

export function RequestList({ list, project }: { list: MatRequest[]; project?: boolean }) {
  const t = useT()
  const [open, setOpen] = useState<number | null>(null)
  const x = list.find((r) => r.id === open)
  return (
    <>
      <ul className="grid gap-2">{list.map((r) => (
        <li key={r.id} className="rounded-3xl bg-white shadow-card transition hover:shadow-lift"><button type="button" onClick={() => setOpen(r.id)} className="flex w-full items-center gap-3 rounded-3xl p-4 text-left">
          <span className="min-w-0 flex-1"><b className="block font-semibold">{qty(r.quantity)} {t(r.material.unit)} {r.material.name}</b><span className="block text-[15px] text-mute">{[project && r.project?.name, r.status === 'ordered' ? t('{0}, due {1}', r.party?.name, r.expected_on && day(r.expected_on)) : r.needed_by && `${t('Needed by')} ${day(r.needed_by)}`].filter(Boolean).join(', ')}</span></span><Status s={r.status} />
        </button>{!!r.checks?.length && <div className="px-4 pb-4"><Checks list={r.checks} /></div>}</li>))}</ul>
      <Sheet open={!!x} onClose={() => setOpen(null)} title={x ? x.material.name : ''}>{x && <RequestBody key={x.id + x.status} r={x} onClose={() => setOpen(null)} />}</Sheet>
    </>
  )
}

const STEPS = ['requested', 'approved', 'ordered', 'received']
export function RequestBody({ r, onClose }: { r: MatRequest; onClose: () => void }) {
  const t = useT()
  const { can, has } = useAuth()
  const toast = useToast()
  const left = +(r.quantity - r.received).toFixed(2)
  const parties = useQuery({ queryKey: ['parties'], queryFn: () => get<Party[]>('/parties'), enabled: ['requested', 'approved'].includes(r.status) && can('material.approve') })
  const [o, setO] = useState({ party_id: 0, rate: r.material.last_rate ? String(r.material.last_rate / 100) : '', expected_on: r.needed_by && r.needed_by > today() ? r.needed_by : today(2), quantity: String(r.quantity) })
  const [got, setGot] = useState(String(left))
  const base = `/projects/${r.project_id}/material-requests/${r.id}`
  const m = useMutation({ mutationFn: ([path, body]: [string, object, string]) => send('POST', `${base}/${path}`, body), onSuccess: (_, [, , msg]) => { toast(t(msg)); onClose() }, onError: (e) => toast(e.message, 'bad') })
  const at = STEPS.indexOf(r.status)
  return (
    <div className="grid gap-5">
      <p className="text-4xl font-semibold tracking-tight">{qty(r.quantity)} {t(r.material.unit)}</p>
      <Checks list={r.checks} />
      {r.status === 'rejected' ? <Status s="rejected" /> : <ol className="grid grid-cols-4 gap-1.5">{STEPS.map((s, i) => <li key={s} aria-current={i === at ? 'step' : undefined}><span className={clsx('block h-2 rounded-full', i <= at ? 'bg-[#d94800]' : 'bg-white hatch')} /><span className={clsx('mt-1.5 block text-[13px]', i <= at ? 'font-medium' : 'text-mute')}>{t(s[0].toUpperCase() + s.slice(1))}</span></li>)}</ol>}
      <dl className="grid grid-cols-2 gap-4 rounded-card bg-white p-5 text-[15px]">{([['Asked by', r.requester?.name], [t('Needed by'), r.needed_by && longDay(r.needed_by)], ['Approved by', r.approver?.name], ['Supplier', r.party?.name], ['Order', r.po_no], ['Rate', r.rate ? t('{0} per {1}', inr(r.rate), t(r.material.unit)) : null], ['Arrived so far', r.received ? `${qty(r.received)} ${t(r.material.unit)}` : null], [t('Note'), r.note]] as [string, string | null | undefined][]).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-mute">{t(k)}</dt><dd className="font-medium">{v}</dd></div>)}</dl>

      {has('supplier_quotes') && can('material.approve') && ['requested', 'approved'].includes(r.status) && <Rates r={r} parties={parties.data ?? []} picked={r.status === 'approved' ? o.party_id : 0} onPick={r.status === 'approved' ? (x) => setO({ ...o, party_id: x.party.id, rate: String(x.rate / 100), expected_on: x.delivery_on && x.delivery_on.slice(0, 10) > today() ? x.delivery_on.slice(0, 10) : o.expected_on }) : undefined} />}

      {r.status === 'requested' && can('material.approve') && <div className="grid grid-cols-2 gap-2"><Button tone="line" disabled={m.isPending} onClick={() => m.mutate(['decide', { approve: false }, 'Declined'])}>{t('Decline')}</Button><Button tone="brand" busy={m.isPending} onClick={() => m.mutate(['decide', { approve: true }, 'Approved'])}>{t('Approve')}</Button></div>}

      {r.status === 'approved' && can('material.approve') && (
        <form className="grid gap-4 rounded-card bg-white p-5" onSubmit={(e) => { e.preventDefault(); m.mutate(['order', { party_id: o.party_id, rate: toPaise(o.rate), expected_on: o.expected_on, quantity: +o.quantity }, 'Order placed']) }}>
          <h3 className="font-semibold">{t('Place the order')}</h3>
          <Field label={t('Supplier')}><select className="field" required value={o.party_id || ''} onChange={(e) => setO({ ...o, party_id: +e.target.value })}><option value="" disabled>{t('Choose')}</option>{parties.data?.filter((x) => x.type !== 'client').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-3"><Field label={t('How much?')}><input className="field" type="number" inputMode="decimal" min="0.01" step="0.01" required value={o.quantity} onChange={(e) => setO({ ...o, quantity: e.target.value })} /></Field><Field label={t('₹ per {0}', t(r.material.unit))}><input className="field" type="number" inputMode="decimal" min="0.01" step="0.01" required value={o.rate} onChange={(e) => setO({ ...o, rate: e.target.value })} /></Field></div>
          <Field label={t('Arrives on')}><input type="date" className="field" min={today()} required value={o.expected_on} onChange={(e) => setO({ ...o, expected_on: e.target.value })} /></Field>
          <p className="flex justify-between text-lg"><span>{t('Total')}</span><b className="font-semibold tabular-nums">{inr(Math.round(+o.quantity * toPaise(o.rate || 0)))}</b></p>
          <Button type="submit" tone="brand" busy={m.isPending} disabled={!o.party_id}>{t('Create order')}</Button>
          <p className="text-sm text-mute">{t('This makes the order in your records. Call or message the supplier to confirm it.')}</p>
        </form>
      )}

      {r.status === 'ordered' && can('stock.manage') && (
        <form className="grid gap-4 rounded-card bg-white p-5" onSubmit={(e) => { e.preventDefault(); m.mutate(['receive', { quantity: +got, date: today() }, 'Stock updated and bill raised']) }}>
          <h3 className="font-semibold">{t('Has it arrived?')}</h3>
          <Field label={t('Count what came ({0})', t(r.material.unit))} hint={t('{0} still to come on this order', qty(left))}><input className="field text-xl font-semibold" type="number" inputMode="decimal" min="0.01" max={left} step="0.01" required value={got} onChange={(e) => setGot(e.target.value)} /></Field>
          <Button type="submit" tone="brand" busy={m.isPending}>{t('Confirm delivery')}</Button>
          <p className="text-sm text-mute">{t(`One tap updates stock, the order and the supplier's bill.`)}</p>
        </form>
      )}
    </div>
  )
}

/** What each supplier said, cheapest first. Tapping one fills the order form. */
function Rates({ r, parties, picked, onPick }: { r: MatRequest; parties: Party[]; picked: number; onPick?: (q: NonNullable<MatRequest['quotes']>[number]) => void }) {
  const toast = useToast()
  const list = r.quotes ?? []
  const [f, set] = useState<null | { party_id: number; rate: string; delivery_on: string }>(null)
  const m = useMutation({ mutationFn: () => send('POST', `/projects/${r.project_id}/material-requests/${r.id}/quotes`, { party_id: f!.party_id, rate: toPaise(f!.rate), delivery_on: f!.delivery_on || null }), onSuccess: () => { toast(t('Rate saved')); set(null) }, onError: (e) => toast(e.message, 'bad') })
  const best = list[0]?.rate
  return (
    <section className="grid gap-3 rounded-card bg-white p-5">
      <h3 className="font-semibold">{t('Rates from suppliers')}</h3>
      {list.length > 0 && <ul className="grid gap-2">{list.map((x) => <li key={x.id}><button type="button" disabled={!onPick} aria-pressed={picked === x.party.id} onClick={() => onPick?.(x)} className={clsx('flex w-full items-center justify-between gap-3 rounded-2xl border-2 bg-sunk px-4 py-3 text-left', picked === x.party.id ? 'border-[#d94800]' : 'border-transparent')}><span><b className="block font-medium">{x.party.name}</b><span className="text-[15px] text-mute">{x.rate === best ? <span className="font-medium text-good">{t('Lowest')}</span> : t('{0} more in all', inr(Math.round((x.rate - best!) * r.quantity)))}{x.delivery_on && `, ${t('by {0}', day(x.delivery_on))}`}</span></span><b className="font-semibold tabular-nums">{inr(x.rate)}</b></button></li>)}</ul>}
      {f ? <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
        <Field label={t('Supplier')}><select className="field" value={f.party_id} onChange={(e) => set({ ...f, party_id: +e.target.value })}><option value={0} disabled>{t('Choose')}</option>{parties.filter((x) => x.type !== 'client').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-3"><Field label={t('₹ per {0}', t(r.material.unit))}><input className="field" type="number" inputMode="decimal" min="0.01" step="0.01" required value={f.rate} onChange={(e) => set({ ...f, rate: e.target.value })} /></Field><Field label={t('Arrives on')}><input type="date" className="field px-3" min={today()} value={f.delivery_on} onChange={(e) => set({ ...f, delivery_on: e.target.value })} /></Field></div>
        <div className="flex gap-2"><Button small type="submit" busy={m.isPending} disabled={!f.party_id || !(+f.rate > 0)}>{t('Save')}</Button><Button small tone="line" onClick={() => set(null)}>{t('Cancel')}</Button></div>
      </form> : <Button small tone="line" icon={Plus} className="justify-self-start" onClick={() => set({ party_id: 0, rate: '', delivery_on: '' })}>{t("Add a supplier's rate")}</Button>}
    </section>
  )
}

export function MaterialsTab({ p }: { p: ProjectDetail }) {
  const { can } = useAuth()
  const t = useT()
  const toast = useToast()
  const [sheet, setSheet] = useState<null | 'ask' | 'move'>(null)
  const [picked, setPicked] = useState(0)
  const q = useQuery({ queryKey: ['project', p.id, 'materials'], queryFn: () => get<{ balances: Balance[]; requests: MatRequest[]; moves: Move[] }>(`/projects/${p.id}/materials`) })
  const mats = useQuery({ queryKey: ['catalogue'], queryFn: () => get<Material[]>('/materials') })
  return (
    <Load q={q}>
      {(d) => {
        const open = d.requests.filter((r) => ['requested', 'approved', 'ordered'].includes(r.status))
        const mat = (id: number) => mats.data?.find((x) => x.id === id)
        return (
          <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr] lg:items-start">
            <div className="grid gap-5">
              <div className="flex flex-wrap gap-2">
                {can('material.request') && <Button tone="brand" icon={Plus} onClick={() => setSheet('ask')}>{t('Request material')}</Button>}
                {can('stock.manage') && !!d.balances.length && <Button icon={Shuffle} onClick={() => { setPicked(0); setSheet('move') }}>{t('Used or moved')}</Button>}
                {can('stock.manage', 'finance.view') && <Button tone="line" icon={Download} onClick={() => download(`/projects/${p.id}/export/materials`, `${p.name} stock.csv`).catch((e) => toast(e.message, 'bad'))}>{t('Excel')}</Button>}
              </div>
              <Card className="p-6">
                <Head title={t('In stock at this site')} className="mb-3" />
                {d.balances.length ? <ul className="grid gap-5">{d.balances.map((b) => {
                  const x = mat(b.material_id); if (!x) return null
                  const low = x.min_stock > 0 && b.balance < x.min_stock
                  const inner = <><span className="mb-2 flex items-baseline justify-between gap-3"><span className="font-medium">{x.name}</span><span className="tabular-nums"><b className={clsx('text-xl font-semibold', low && 'text-bad')}>{qty(b.balance)}</b> <span className="text-[15px] text-mute">{t(x.unit)}</span></span></span>
                    <span className="relative block h-3 overflow-hidden rounded-full bg-sunk hatch"><span className={clsx('absolute inset-y-0 left-0 rounded-full', low ? 'bg-bad' : 'bg-amber')} style={{ width: `${Math.max(1, Math.min(100, (b.balance / (b.received || 1)) * 100))}%` }} /></span>
                    <span className="mt-1.5 block text-sm text-mute">{t('{0} came, {1} used', qty(b.received), qty(b.used))}{b.damaged > 0 && t(', {0} damaged', qty(b.damaged))}{low && <span className="font-medium text-bad">{t('. Below the minimum of {0}', qty(x.min_stock))}</span>}</span></>
                  return <li key={b.material_id}>{can('stock.manage') ? <button type="button" className="block w-full text-left" onClick={() => { setPicked(b.material_id); setSheet('move') }}>{inner}</button> : inner}</li>
                })}</ul> : <Empty icon={Package} title={t('Nothing in stock')}>{t('Stock appears when a delivery is confirmed.')}</Empty>}
              </Card>
            </div>
            <div className="grid gap-5">
              {!!open.length && <section><Head title={t('On the way')} className="mb-2" /><RequestList list={open} /></section>}
              {!!d.moves.length && <Card className="p-6"><Head title={t('Stock history')} className="mb-2" /><ul className="divide-y divide-line">{d.moves.slice(0, 14).map((x) => <li key={x.id} className="flex justify-between gap-3 py-3"><span className="min-w-0"><b className="block font-medium">{t(MOVE[x.type])}: {x.material.name}</b><span className="block truncate text-sm text-mute">{[day(x.date), x.user?.name, x.note].filter(Boolean).join(', ')}</span></span><b className={clsx('shrink-0 font-semibold tabular-nums', x.quantity > 0 ? 'text-good' : '')}>{x.quantity > 0 ? '+' : ''}{qty(x.quantity)}</b></li>)}</ul></Card>}
            </div>
            <ActionSheet action={sheet === 'ask' ? 'material' : null} projectId={p.id} onClose={() => setSheet(null)} />
            <Sheet open={sheet === 'move'} onClose={() => setSheet(null)} title={t('Used or moved')}><MoveForm key={picked} p={p} balances={d.balances} mats={mats.data ?? []} picked={picked} onDone={() => setSheet(null)} /></Sheet>
          </div>
        )
      }}
    </Load>
  )
}

function MoveForm({ p, balances, mats, picked, onDone }: { p: ProjectDetail; balances: Balance[]; mats: Material[]; picked: number; onDone: () => void }) {
  const projects = useQuery({ queryKey: ['projects'], queryFn: () => get<Project[]>('/projects') })
  const [f, set] = useState({ material_id: picked || balances[0]?.material_id, type: 'issue', quantity: '', to_project_id: 0, note: '' })
  const m = useFieldEntry(onDone)
  const x = mats.find((a) => a.id === f.material_id)
  const have = balances.find((b) => b.material_id === f.material_id)?.balance ?? 0
  const count = f.type === 'adjust'
  const tooMuch = !count && f.type !== 'return' && +f.quantity > have
  return (
    <FormBody busy={m.isPending} label={t('Save')} disabled={f.quantity === '' || (!count && !(+f.quantity > 0)) || tooMuch || (f.type === 'transfer' && !f.to_project_id) || (['damage', 'adjust'].includes(f.type) && !f.note.trim())}
      onSubmit={() => m.mutate([{ method: 'POST', path: `/projects/${p.id}/stock-moves`, label: `${t(MOVE[f.type])} ${f.quantity} ${x?.name}`, json: { ...f, quantity: +f.quantity, to_project_id: f.type === 'transfer' ? f.to_project_id : null, date: today() } }])}>
      <Field label={t('Material')} hint={x && t('{0} {1} in stock', qty(have), t(x.unit))}><select className="field" value={f.material_id} onChange={(e) => set({ ...f, material_id: +e.target.value })}>{balances.map((b) => <option key={b.material_id} value={b.material_id}>{mats.find((a) => a.id === b.material_id)?.name}</option>)}</select></Field>
      <Choice label={t('What happened?')} value={f.type} onChange={(v) => set({ ...f, type: v })} items={[{ id: 'issue', label: t('Used on site') }, { id: 'transfer', label: t('Sent to another site') }, { id: 'damage', label: t('Damaged') }, { id: 'return', label: t('Came back unused') }, { id: 'adjust', label: t('I counted the stock') }]} />
      <Field label={count ? t('How much is really there? ({0})', t(x?.unit ?? '')) : t('How much? ({0})', t(x?.unit ?? ''))} error={tooMuch ? t('Only {0} in stock', qty(have)) : undefined}><input className="field text-xl font-semibold" type="number" inputMode="decimal" min="0" step="0.01" value={f.quantity} onChange={(e) => set({ ...f, quantity: e.target.value })} /></Field>
      {f.type === 'transfer' && <Field label={t('Which site?')}><select className="field" value={f.to_project_id} onChange={(e) => set({ ...f, to_project_id: +e.target.value })}><option value={0} disabled>{t('Choose')}</option>{projects.data?.filter((a) => a.id !== p.id && a.status !== 'completed').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>}
      <Field label={['damage', 'adjust'].includes(f.type) ? t('Why?') : t('Note')}><input className="field" value={f.note} onChange={(e) => set({ ...f, note: e.target.value })} /></Field>
    </FormBody>
  )
}
