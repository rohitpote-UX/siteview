import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowDownLeft, ArrowUpRight, FileText, MessageCircle, Wallet } from 'lucide-react'
import { useState } from 'react'
import { METHODS } from '../forms/forms'
import { get, send } from '../lib/api'
import { useAuth } from '../lib/auth'
import { day, inr, longDay, toPaise, today } from '../lib/format'
import { t, useT } from '../lib/i18n'
import type { Bill, Party } from '../lib/types'
import { Sum } from '../pages/project/Contracts'
import { Checks } from './Checks'
import { Button, Choice, Field, Sheet, Status, useToast } from './kit'

export function BillList({ bills, project }: { bills: Bill[]; project?: boolean }) {
  const [open, setOpen] = useState<number | null>(null)
  const x = bills.find((b) => b.id === open)
  return (
    <>
      <ul className="divide-y divide-line overflow-hidden rounded-card bg-white shadow-card">
        {bills.map((b) => (
          <li key={b.id}><button type="button" onClick={() => setOpen(b.id)} className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition hover:bg-sunk md:px-5">
            <span className={clsx('grid size-11 shrink-0 place-items-center rounded-2xl', b.type === 'income' ? 'bg-goodbg text-good' : 'bg-peach text-ember')}>{b.type === 'income' ? <ArrowDownLeft className="size-5" aria-label={t('Client bill')} /> : <ArrowUpRight className="size-5" aria-label={t('Cost')} />}</span>
            <span className="min-w-0 flex-1"><b className="block truncate font-medium">{b.party?.name ?? b.description ?? t(b.category)}</b><span className="block truncate text-sm text-mute">{[b.voucher_no, day(b.date), project ? b.project?.name : b.party ? b.description ?? t(b.category) : t(b.category)].filter(Boolean).join(', ')}</span></span>
            <span className="grid shrink-0 justify-items-end gap-1"><b className={clsx('text-[17px] font-semibold tabular-nums', b.status === 'void' && 'text-mute line-through')}>{inr(b.amount)}</b><Status s={b.status} /></span>
          </button>{!!b.checks?.length && <div className="px-4 pb-3.5 md:px-5"><Checks list={b.checks} /></div>}</li>
        ))}
      </ul>
      <Sheet open={!!x} onClose={() => setOpen(null)} title={x?.voucher_no ?? ''}>{x && <BillBody key={x.id} b={x} />}</Sheet>
    </>
  )
}

export function BillBody({ b }: { b: Bill }) {
  const t = useT()
  const { can, user } = useAuth()
  const toast = useToast()
  const [pay, setPay] = useState({ amount: String(b.due / 100), method: 'upi' as string, date: today(), reference: '' })
  const [mode, setMode] = useState<null | 'pay' | 'void' | number>(null)
  const [reason, setReason] = useState('')
  const base = `/projects/${b.project_id}`
  const m = useMutation({
    mutationFn: ([path, body]: [string, object, string]) => send('POST', base + path, body),
    onSuccess: (_, [, , msg]) => { toast(t(msg)); setMode(null); setReason('') }, onError: (e) => toast(e.message, 'bad'),
  })
  const income = b.type === 'income'
  const mayVoid = can('finance.record') && !['void'].includes(b.status) && (can('finance.approve') || (b.created_by === user!.id && b.approval === 'pending'))
  return (
    <div className="grid gap-5">
      <div><p className="text-5xl font-semibold tracking-tight tabular-nums">{inr(b.amount)}</p><div className="mt-3"><Status s={b.status} /></div></div>
      <dl className="grid grid-cols-2 gap-4 rounded-card bg-white p-5 text-[15px]">
        {([[income ? 'Client' : 'Paid to', b.party?.name], ['Project', b.project?.name], ['For', b.description], ['Category', t(b.category)], [t('Date'), longDay(b.date)], ['Pay by', b.due_date && longDay(b.due_date)], ['Entered by', b.creator?.name], [b.approval === 'rejected' ? 'Declined by' : 'Approved by', b.approver?.name], ['Void because', b.void_reason]] as [string, string | null | undefined][]).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-mute">{t(k)}</dt><dd className="font-medium">{v}</dd></div>)}
      </dl>
      {b.ra_bill && <Sum gross={b.ra_bill.gross} s={{ ...b.ra_bill, net: b.ra_bill.gross + b.ra_bill.gst - b.ra_bill.retention - b.ra_bill.tds }} client={income} />}
      {b.cash_by && <p className="flex items-center gap-3 rounded-2xl bg-sunk px-4 py-3 text-[15px]"><Wallet className="size-5 text-ember" aria-hidden />{typeof b.cash_by === 'object' ? t('Paid from the site cash of {0}', b.cash_by.name) : t('Paid from site cash')}</p>}
      {b.bill_url && <a href={b.bill_url} target="_blank" rel="noreferrer" className="flex min-h-13 items-center gap-3 rounded-2xl border border-line bg-white px-4 font-medium"><FileText className="size-5 text-ember" aria-hidden />{t('See the bill')}</a>}

      <Checks list={b.checks} />
      {b.status === 'pending' && can('finance.approve') && <div className="grid grid-cols-2 gap-2"><Button tone="line" disabled={m.isPending} onClick={() => m.mutate([`/transactions/${b.id}/decide`, { approve: false }, 'Declined'])}>{t('Decline')}</Button><Button tone="brand" busy={m.isPending} onClick={() => m.mutate([`/transactions/${b.id}/decide`, { approve: true }, 'Approved'])}>{t('Approve')}</Button></div>}

      {b.approval === 'approved' && b.status !== 'void' && (
        <section>
          <div className="mb-3 flex justify-between"><h3 className="font-semibold">{t('Payments')}</h3><span className="text-[15px] text-mute">{b.due > 0 ? t(income ? '{0} to receive' : '{0} to pay', inr(b.due)) : t('Fully paid')}</span></div>
          <ul className="grid gap-2">{b.payments.map((x) => <li key={x.id} className="flex items-center gap-3 rounded-2xl bg-white px-4 py-2.5"><span className="flex-1"><b className={clsx('font-medium tabular-nums', x.voided_at && 'text-mute line-through')}>{inr(x.amount)}</b><span className="block text-sm text-mute">{[x.voucher_no, day(x.date), t(METHODS.find((k) => k.id === x.method)?.label ?? x.method), x.reference, x.void_reason && `${t('void')}: ${x.void_reason}`].filter(Boolean).join(', ')}</span></span>{!x.voided_at && can('finance.record') && can('finance.approve') && <Button small tone="line" onClick={() => setMode(x.id)}>{t('Undo')}</Button>}</li>)}</ul>
          {b.due > 0 && can('finance.record') && mode !== 'pay' && <Button tone="brand" className="mt-3 w-full" onClick={() => setMode('pay')}>{income ? t('Record money received') : t('Record a payment')}</Button>}
          {income && b.due > 0 && <Remind b={b} />}
          {mode === 'pay' && (
            <form className="mt-3 grid gap-4 rounded-card bg-white p-5" onSubmit={(e) => { e.preventDefault(); m.mutate([`/transactions/${b.id}/payments`, { ...pay, amount: toPaise(pay.amount), reference: pay.reference || null }, income ? 'Receipt saved' : 'Payment saved']) }}>
              <Field label={t('Amount')} error={toPaise(pay.amount) > b.due ? t('Only {0} is due', inr(b.due)) : undefined}><input className="field text-xl font-semibold" type="number" inputMode="decimal" min="0.01" step="0.01" required value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></Field>
              <Choice label={t('How?')} value={pay.method} onChange={(v) => setPay({ ...pay, method: v })} items={[...METHODS]} />
              <Field label={t('Date')}><input type="date" className="field" max={today()} required value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} /></Field>
              <Field label={t('UPI or cheque number')}><input className="field" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></Field>
              <p className="text-sm text-mute">{t('This records a payment you have made. Site View does not move money.')}</p>
              <Button type="submit" tone="brand" busy={m.isPending} disabled={!(+pay.amount > 0) || toPaise(pay.amount) > b.due}>{t('Save')}</Button>
            </form>
          )}
        </section>
      )}
      {(mode === 'void' || typeof mode === 'number') && (
        <form className="grid gap-3 rounded-card bg-white p-5" onSubmit={(e) => { e.preventDefault(); m.mutate([mode === 'void' ? `/transactions/${b.id}/void` : `/payments/${mode}/void`, { reason }, 'Marked void']) }}>
          <Field label={t('Why is it wrong?')} hint={t('The entry stays in your records, crossed out, with this reason.')}><input className="field" required autoFocus value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <Button type="submit" tone="bad" busy={m.isPending}>{mode === 'void' ? t('Void this bill') : t('Void this payment')}</Button>
        </form>
      )}
      {mayVoid && mode === null && !b.payments.some((x) => !x.voided_at) && <Button tone="line" onClick={() => setMode('void')}>{t('Entered by mistake')}</Button>}
    </div>
  )
}

/** Opens WhatsApp with the message written. The person picks the chat and sends it. */
function Remind({ b }: { b: Bill }) {
  const { can, user } = useAuth()
  const parties = useQuery({ queryKey: ['parties'], queryFn: () => get<Party[]>('/parties'), enabled: can('finance.view') })
  const phone = parties.data?.find((p) => p.id === b.party?.id)?.phone?.replace(/\D/g, '') ?? ''
  const text = [t('Hello {0},', b.party?.name ?? ''), t(b.status === 'overdue' ? '{0} is due on bill {1} for {2}. It was to be paid by {3}.' : '{0} is due on bill {1} for {2}.', inr(b.due), b.voucher_no, b.project?.name ?? '', b.due_date ? day(b.due_date) : ''), t('Please pay when you can. Thank you.'), user!.business.name].join('\n')
  return <a href={`https://wa.me/${phone.length === 10 ? `91${phone}` : phone}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="mt-2 flex h-13 items-center justify-center gap-2 rounded-full border border-line bg-white px-5 font-medium"><MessageCircle className="size-5 text-good" aria-hidden />{t('Remind on WhatsApp')}</a>
}
