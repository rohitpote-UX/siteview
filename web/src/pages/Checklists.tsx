import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { ListChecks, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { FormBody } from '../forms/forms'
import { get, send } from '../lib/api'
import { t, useT } from '../lib/i18n'
import type { Checklist } from '../lib/types'
import { Button, Card, Choice, Empty, Field, Head, IconButton, Load, Sheet, useToast } from '../ui/kit'

type Ready = Pick<Checklist, 'name' | 'kind' | 'items'>

export default function Checklists() {
  const t = useT()
  const [open, setOpen] = useState<Checklist | Ready | 'new' | null>(null)
  const q = useQuery({ queryKey: ['checklists'], queryFn: () => get<{ checklists: Checklist[]; ready: Ready[] }>('/checklists') })
  const card = (c: Checklist | Ready, off?: boolean) => <button type="button" onClick={() => setOpen(c)} className={clsx('h-full w-full rounded-card bg-white p-5 text-left shadow-card transition hover:shadow-lift', off && 'opacity-60')}><b className="block font-semibold">{t(c.name)}</b><span className="text-[15px] text-mute">{t(c.kind === 'safety' ? 'Safety' : 'Quality')}, {t('{0} points', c.items.length)}{off && `, ${t('not in use')}`}</span></button>
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2"><h1 className="text-4xl font-semibold tracking-tight">{t('Checklists')}</h1><Button icon={Plus} onClick={() => setOpen('new')}>{t('New checklist')}</Button></div>
      <Load q={q}>{(d) => <>
        {d.checklists.length ? <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{d.checklists.map((c) => <li key={c.id}>{card(c, !c.is_active)}</li>)}</ul> : <Card><Empty icon={ListChecks} title={t('No checklists yet')}>{t('Start with a ready-made one below, or write your own.')}</Empty></Card>}
        {!!d.ready.length && <section><Head title={t('Ready-made')} /><p className="mb-3 text-mute">{t('Open one, change it to suit your work and save. Let your engineer read it before you rely on it.')}</p><ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{d.ready.map((c) => <li key={c.name}>{card(c)}</li>)}</ul></section>}
      </>}</Load>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open === 'new' ? t('New checklist') : t(open?.name ?? '')}>{open && <ListForm key={open === 'new' ? '' : open.name} c={open === 'new' ? null : open} onDone={() => setOpen(null)} />}</Sheet>
    </div>
  )
}

function ListForm({ c, onDone }: { c: Checklist | Ready | null; onDone: () => void }) {
  const toast = useToast()
  const mine = c && 'id' in c ? c : null
  const [f, set] = useState({ name: c?.name ?? '', kind: c?.kind ?? 'quality' as Checklist['kind'], items: c?.items ?? [''] })
  const items = f.items.map((x) => x.trim()).filter(Boolean)
  const m = useMutation({ mutationFn: (active?: boolean) => send(mine ? 'PATCH' : 'POST', `/checklists${mine ? `/${mine.id}` : ''}`, active === undefined ? { ...f, items } : { is_active: active }), onSuccess: () => { toast(t('Saved')); onDone() }, onError: (e) => toast(e.message, 'bad') })
  return (
    <FormBody onSubmit={() => m.mutate(undefined)} busy={m.isPending} label={t('Save checklist')} disabled={!f.name.trim() || !items.length}>
      <Field label={t('Name')}><input className="field" required maxLength={80} value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} /></Field>
      <Choice label={t('What is it for?')} value={f.kind} onChange={(kind) => set({ ...f, kind })} items={[{ id: 'quality', label: t('Quality') }, { id: 'safety', label: t('Safety') }]} />
      <fieldset className="grid gap-2"><legend className="mb-2 text-[15px] font-medium">{t('Points to check')}</legend><p className="mb-1 text-sm text-mute">{t('Write each so that "yes" means it is fine.')}</p>
        {f.items.map((x, i) => <div key={i} className="flex items-start gap-1"><textarea className="field h-auto min-h-13 resize-none py-3 field-sizing-content" rows={1} aria-label={t('Point {0}', i + 1)} maxLength={200} value={x} onChange={(e) => set({ ...f, items: f.items.map((y, j) => (j === i ? e.target.value : y)) })} /><IconButton icon={Trash2} label={t('Remove point {0}', i + 1)} className="border-0" disabled={f.items.length === 1} onClick={() => set({ ...f, items: f.items.filter((_, j) => j !== i) })} /></div>)}
        <Button small tone="line" icon={Plus} className="justify-self-start" disabled={f.items.length >= 50} onClick={() => set({ ...f, items: [...f.items, ''] })}>{t('Add a point')}</Button></fieldset>
      {mine && <Button tone="line" disabled={m.isPending} onClick={() => m.mutate(!mine.is_active)}>{mine.is_active ? t('Stop using it') : t('Use it again')}</Button>}
    </FormBody>
  )
}
