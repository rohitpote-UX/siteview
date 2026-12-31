import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { Package, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FormBody } from '../forms/forms'
import { get, send } from '../lib/api'
import { useAuth } from '../lib/auth'
import { inr, qty } from '../lib/format'
import { t, useT } from '../lib/i18n'
import type { Balance, MatRequest, Material, Ref } from '../lib/types'
import { Button, Card, Choice, Empty, Field, Head, Load, Sheet, useToast } from '../ui/kit'
import { RequestList } from './project/Materials'

const UNITS = ['bags', 'kg', 'tonnes', 'brass', 'pcs', 'sq ft', 'sq m', 'cu ft', 'cu m', 'running ft', 'litres', 'boxes']

/** Every material at every site, so a shortage at one can be met from another before buying more. */
export default function Operations() {
  const t = useT()
  const { can } = useAuth()
  const [adding, setAdding] = useState(false)
  const q = useQuery({ queryKey: ['stock'], queryFn: () => get<{ projects: Ref[]; materials: Material[]; balances: Balance[]; requests: MatRequest[] }>('/stock') })
  return (
    <div className="grid gap-6">
      <div className="flex items-center justify-between gap-4 pt-2"><h1 className="text-4xl font-semibold tracking-tight">{t('Materials')}</h1>{can('stock.manage', 'material.approve') && <Button icon={Plus} onClick={() => setAdding(true)}>{t('New material')}</Button>}</div>
      <Load q={q}>{(d) => (
        <div className="grid gap-6 xl:grid-cols-[1fr_1.7fr] xl:items-start">
          <section><Head title={t('Requests and orders')} className="mb-2" />{d.requests.length ? <RequestList list={d.requests} project /> : <Card><Empty icon={Package} title={t('No open requests')} /></Card>}</section>
          <section className="min-w-0"><Head title={t('Stock at every site')} className="mb-2" />
            {d.materials.length ? <ul className="grid gap-3 md:grid-cols-2">{d.materials.map((m) => {
              const rows = d.projects.map((p) => ({ p, b: d.balances.find((x) => x.project_id === p.id && x.material_id === m.id)?.balance })).filter((r) => r.b !== undefined) as { p: Ref; b: number }[]
              return <li key={m.id}><Card className="h-full p-5"><div className="mb-3 flex justify-between gap-3"><span><b className="block font-semibold">{m.name}</b><span className="text-sm text-mute">{m.last_rate ? t('Last bought at {0}', inr(m.last_rate)) : t(m.category ?? '')}</span></span><span className="text-right"><b className="text-xl font-semibold tabular-nums">{qty(rows.reduce((s, r) => s + r.b, 0))}</b><span className="block text-sm text-mute">{t(m.unit)}</span></span></div>
                {rows.length ? <ul className="grid gap-1 border-t border-line pt-2">{rows.map((r) => { const low = m.min_stock > 0 && r.b < m.min_stock; return <li key={r.p.id}><Link to={`/projects/${r.p.id}/materials`} className="flex min-h-9 items-center justify-between gap-3 text-[15px]"><span className="truncate text-mute">{r.p.name}</span><span className={clsx('shrink-0 font-medium tabular-nums', low && 'text-bad')}>{qty(r.b)}{low && ` ${t('low')}`}</span></Link></li> })}</ul> : <p className="border-t border-line pt-3 text-[15px] text-mute">{t('None at any site.')}</p>}</Card></li> })}</ul> : <Card><Empty icon={Package} title={t('No materials yet')}>{t('Add cement, steel, sand and whatever else you buy. You only do it once.')}</Empty></Card>}
          </section>
        </div>)}</Load>
      <Sheet open={adding} onClose={() => setAdding(false)} title={t('New material')}><MaterialNew onDone={() => setAdding(false)} /></Sheet>
    </div>
  )
}

function MaterialNew({ onDone }: { onDone: () => void }) {
  const toast = useToast()
  const [f, set] = useState({ name: '', unit: 'bags', other: '', min_stock: '' })
  const unit = f.unit === 'other' ? f.other : f.unit
  const m = useMutation({ mutationFn: () => send('POST', '/materials', { name: f.name, unit, min_stock: +f.min_stock || 0 }), onSuccess: () => { toast(t('{0} added', f.name)); onDone() }, onError: (e) => toast(e.message, 'bad') })
  return (
    <FormBody onSubmit={() => m.mutate()} busy={m.isPending} label={t('Save')} disabled={!f.name.trim() || !unit.trim()}>
      <Field label={t('Name')}><input className="field" required placeholder={t('Cement PPC')} value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} /></Field>
      <Choice label={t('Measured in')} value={f.unit} onChange={(v) => set({ ...f, unit: v })} items={[...UNITS, 'other'].map((u) => ({ id: u, label: u }))} />
      {f.unit === 'other' && <Field label={t('Your unit')}><input className="field" required maxLength={20} value={f.other} onChange={(e) => set({ ...f, other: e.target.value })} /></Field>}
      <Field label={t('Warn me when a site has less than')}><input className="field" type="number" min="0" inputMode="decimal" value={f.min_stock} onChange={(e) => set({ ...f, min_stock: e.target.value })} /></Field>
    </FormBody>
  )
}
