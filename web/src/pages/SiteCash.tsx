import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { HandCoins, Plus, Undo2, Wallet } from 'lucide-react'
import { useState } from 'react'
import { FormBody } from '../forms/forms'
import { ActionSheet } from '../forms/QuickAdd'
import { get, send } from '../lib/api'
import { useAuth } from '../lib/auth'
import { day, inr, toPaise, today } from '../lib/format'
import { t, useT } from '../lib/i18n'
import type { CashDesk } from '../lib/types'
import { Avatar, Button, Card, Choice, Empty, Field, Head, IconButton, Load, Sheet, Status, useToast } from '../ui/kit'
import { ROLES } from './Team'

/** Cash in people's pockets. Given, spent on bills, and what should be left. */
export default function SiteCash() {
  const t = useT()
  const { can, user } = useAuth()
  const toast = useToast()
  const [sheet, setSheet] = useState<number | 'bill' | null>(null)
  const [who, setWho] = useState(0)
  const q = useQuery({ queryKey: ['cash'], queryFn: () => get<CashDesk>('/cash') })
  const undo = useMutation({ mutationFn: ({ id, reason }: { id: number; reason: string }) => send('POST', `/cash/${id}/void`, { reason }), onSuccess: () => toast(t('Marked void')), onError: (e) => toast(e.message, 'bad') })
  const all = can('finance.view')
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2"><h1 className="text-4xl font-semibold tracking-tight">{t('Site cash')}</h1><span className="flex flex-wrap gap-2">{can('finance.record') && <Button icon={HandCoins} onClick={() => setSheet(0)}>{t('Give or take back cash')}</Button>}{can('expense.submit') && <Button tone="brand" icon={Plus} onClick={() => setSheet('bill')}>{t('Add a bill')}</Button>}</span></div>
      <Load q={q}>{(d) => {
        const people = d.people.filter((p) => p.given || p.spent || p.id === user!.id)
        const pick = who && people.some((p) => p.id === who) ? who : 0
        const rows = [
          ...d.moves.filter((m) => !pick || m.user.id === pick).map((m) => ({ key: `m${m.id}`, date: m.date, title: m.kind === 'give' ? t('Given to {0}', m.user.name) : t('{0} gave back', m.user.name), note: [m.voucher_no, m.note, m.void_reason && `${t('void')}: ${m.void_reason}`], amount: m.kind === 'give' ? m.amount : -m.amount, off: !!m.voided_at, status: '', undo: !m.voided_at && can('finance.record') && (can('finance.approve') || m.created_by === user!.id) ? m.id : 0 })),
          ...d.bills.filter((b) => !pick || b.cash_by === pick).map((b) => ({ key: `b${b.id}`, date: b.date, title: b.description ?? t(b.category), note: [b.voucher_no, b.project?.name, all && d.people.find((p) => p.id === b.cash_by)?.name], amount: -b.amount, off: !!b.voided_at || b.approval === 'rejected', status: b.approval === 'approved' || b.voided_at ? '' : b.approval, undo: 0 })),
        ].sort((a, b) => b.date.localeCompare(a.date))
        return (
          <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr] lg:items-start">
            <section className="grid gap-3">{people.map((p) => <button key={p.id} type="button" aria-pressed={pick === p.id} disabled={!all} onClick={() => setWho(pick === p.id ? 0 : p.id)} className={clsx('rounded-card border-2 bg-white p-5 text-left shadow-card transition', pick === p.id ? 'border-[#d94800]' : 'border-transparent')}><span className="flex items-center gap-3"><Avatar name={p.name} /><span className="min-w-0 flex-1"><b className="block truncate font-semibold">{p.id === user!.id ? t('You') : p.name}</b><span className="text-[15px] text-mute">{t(ROLES[p.role][0])}</span></span><span className="text-right"><b className={clsx('block text-2xl font-semibold tabular-nums', p.balance < 0 && 'text-bad')}>{inr(Math.abs(p.balance))}</b><span className="text-sm text-mute">{p.balance < 0 ? t('spent from own pocket') : t('should have left')}</span></span></span><span className="mt-3 flex justify-between border-t border-line pt-3 text-[15px] text-mute"><span>{t('Got {0}', inr(p.given))}</span><span>{t('Spent {0}', inr(p.spent))}</span></span></button>)}</section>
            <Card className="p-6"><Head title={t('Entries')} className="mb-1" />{rows.length ? <ul className="divide-y divide-line">{rows.map((r) => <li key={r.key} className="flex items-center gap-3 py-3"><span className="min-w-0 flex-1"><b className="block truncate font-medium">{r.title}</b><span className="block truncate text-sm text-mute">{[day(r.date), ...r.note].filter(Boolean).join(', ')}</span></span><span className="grid shrink-0 justify-items-end gap-1"><b className={clsx('font-semibold tabular-nums', r.off ? 'text-mute line-through' : r.amount > 0 && 'text-good')}>{r.amount > 0 ? '+' : '-'}{inr(Math.abs(r.amount))}</b>{r.status && <Status s={r.status} />}</span>{!!r.undo && <IconButton icon={Undo2} label={t('Undo')} className="border-0" onClick={() => { const reason = prompt(t('Why is it wrong?'))?.trim(); if (reason) undo.mutate({ id: r.undo, reason: reason.slice(0, 200) }) }} />}</li>)}</ul> : <Empty icon={Wallet} title={t('No site cash yet')}>{t('Give cash to a supervisor here. When they add a bill and choose site cash, the balance goes down by itself.')}</Empty>}</Card>
            <Sheet open={typeof sheet === 'number'} onClose={() => setSheet(null)} title={t('Give or take back cash')}>{typeof sheet === 'number' && <CashForm d={d} start={pick} onDone={() => setSheet(null)} />}</Sheet>
          </div>)
      }}</Load>
      <ActionSheet action={sheet === 'bill' ? 'bill' : null} onClose={() => setSheet(null)} start={SPEND} />
    </div>
  )
}
const SPEND = { cash: true }

function CashForm({ d, start, onDone }: { d: CashDesk; start: number; onDone: () => void }) {
  const toast = useToast()
  const [f, set] = useState({ user_id: start, kind: 'give' as 'give' | 'return', amount: '', date: today(), note: '' })
  const p = d.people.find((x) => x.id === f.user_id)
  const over = f.kind === 'return' && !!p && toPaise(f.amount || 0) > p.balance
  const m = useMutation({ mutationFn: () => send('POST', '/cash', { ...f, amount: toPaise(f.amount), note: f.note || null }), onSuccess: () => { toast(t('Saved')); onDone() }, onError: (e) => toast(e.message, 'bad') })
  return (
    <FormBody onSubmit={() => m.mutate()} busy={m.isPending} label={t('Save')} disabled={!p || !(+f.amount > 0) || over}>
      <Choice label={t('What happened?')} value={f.kind} onChange={(kind) => set({ ...f, kind })} items={[{ id: 'give', label: t('I gave cash') }, { id: 'return', label: t('They gave cash back') }]} />
      <Field label={t('Who?')} hint={p && t('{0} should be left with them now', inr(p.balance))}><select className="field" value={f.user_id} onChange={(e) => set({ ...f, user_id: +e.target.value })}><option value={0} disabled>{t('Choose')}</option>{d.people.filter((x) => x.is_active || x.balance).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
      <Field label={t('Amount')} error={over ? t('They do not have that much cash left.') : undefined}><input className="field text-xl font-semibold" type="number" inputMode="decimal" min="0.01" step="0.01" required value={f.amount} onChange={(e) => set({ ...f, amount: e.target.value })} /></Field>
      <Field label={t('Date')}><input type="date" className="field" max={today()} required value={f.date} onChange={(e) => set({ ...f, date: e.target.value })} /></Field>
      <Field label={t('Note')}><input className="field" maxLength={200} value={f.note} onChange={(e) => set({ ...f, note: e.target.value })} /></Field>
    </FormBody>
  )
}
