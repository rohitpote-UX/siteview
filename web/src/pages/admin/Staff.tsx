import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { UserPlus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../../lib/api'
import { admin, type AdminMe, type LogRow } from '../../lib/admin'
import { longDay, time } from '../../lib/format'
import { Avatar, Button, Card, Choice, Field, Load, Sheet, useToast } from '../../ui/kit'
import { OneTime } from './parts'

const ROLES: [AdminMe['role'], string, string][] = [['setup', 'Setup', 'Adds companies, switches features, sets plans and dates.'], ['full', 'Full admin', 'Also: our revenue, our team, owner passwords, closing a company, website sign-up.']]

export function Staff({ me }: { me: AdminMe }) {
  const q = useQuery({ queryKey: ['admin', 'staff'], queryFn: () => admin<AdminMe[]>('GET', '/staff') })
  const [open, setOpen] = useState<AdminMe | 'new' | null>(null)
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4"><h1 className="text-4xl font-semibold tracking-tight">Our team</h1><Button icon={UserPlus} onClick={() => setOpen('new')}>Add person</Button></div>
      <Load q={q}>{(list) => <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{list.map((a) => {
        const body = <><Avatar name={a.name} /><span className="min-w-0 flex-1"><b className="block truncate font-semibold">{a.name}{a.id === me.id && ' (you)'}</b><span className="block truncate text-[15px] text-mute">{ROLES.find(([r]) => r === a.role)![1]}{!a.is_active && ', switched off'}</span></span></>
        const cls = clsx('flex w-full items-center gap-4 rounded-card bg-white p-5 text-left shadow-card', !a.is_active && 'opacity-60')
        return <li key={a.id}>{a.id === me.id ? <div className={cls}>{body}</div> : <button type="button" className={clsx(cls, 'transition hover:shadow-lift')} onClick={() => setOpen(a)}>{body}</button>}</li>
      })}</ul>}</Load>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open === 'new' ? 'Add person' : open?.name ?? ''}>{open && <StaffForm key={open === 'new' ? 0 : open.id} a={open === 'new' ? null : open} onDone={() => setOpen(null)} />}</Sheet>
    </div>
  )
}

function StaffForm({ a, onDone }: { a: AdminMe | null; onDone: () => void }) {
  const toast = useToast()
  const [f, set] = useState({ name: a?.name ?? '', email: a?.email ?? '', role: a?.role ?? 'setup' as AdminMe['role'] })
  const m = useMutation({
    mutationFn: (extra?: object) => admin<{ password?: string }>(a ? 'PATCH' : 'POST', a ? `/staff/${a.id}` : '/staff', a ? extra ?? { name: f.name, role: f.role } : f),
    onSuccess: (r) => { if (!r.password) { toast('Saved'); onDone() } }, onError: (e) => toast(e.message, 'bad'),
  })
  if (m.data?.password) return <OneTime title={`${f.name} can sign in now. Send them this.`} lines={[`Site View admin: ${location.origin}/admin`, `Email: ${f.email}`, `Password: ${m.data.password}`, 'Please change it under My account.']} onDone={onDone} />
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); m.mutate(undefined) }}>
      <Field label="Name"><input className="field" required maxLength={120} value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} /></Field>
      {!a && <Field label="Email" error={m.error instanceof ApiError ? m.error.fields.email?.[0] : undefined}><input className="field" type="email" required value={f.email} onChange={(e) => set({ ...f, email: e.target.value })} /></Field>}
      <div><Choice label="What can they do?" value={f.role} onChange={(role) => set({ ...f, role })} items={ROLES.map(([id, label]) => ({ id, label }))} /><p className="mt-2 text-[15px] text-mute">{ROLES.find(([r]) => r === f.role)![2]}</p></div>
      <Button type="submit" tone="brand" busy={m.isPending}>{a ? 'Save changes' : 'Create login'}</Button>
      {a?.is_active && <Button tone="line" disabled={m.isPending} onClick={() => { if (confirm(`Give ${a.name} a new password? They are signed out everywhere.`)) m.mutate({ new_password: true }) }}>They forgot their password</Button>}
      {a && <Button tone={a.is_active ? 'bad' : 'line'} disabled={m.isPending} onClick={() => m.mutate({ is_active: !a.is_active })}>{a.is_active ? 'Switch off login' : 'Switch login back on'}</Button>}
    </form>
  )
}

const DID: Record<string, string> = {
  'company.added': 'added the company', 'company.signed_up': 'signed up on the website', 'company.updated': 'changed', features_on: 'switched on', features_off: 'switched off', status_active: 'made active', status_read_only: 'made read-only', status_closed: 'closed',
  'plan.added': 'added the plan', 'plan.changed': 'changed the plan', 'plan.used': 'moved this company to the plan', support_phone: 'set the phone number for clients to',
  'payment.added': 'recorded a payment from', 'payment.cancelled': 'cancelled a payment from', 'price.set': 'changed the price of',
  owner_password: 'made a new password for', 'admin.added': 'added to our team', 'admin.updated': 'changed the access of', 'admin.password': 'changed their own password', 'admin.console': 'added on the server', 'signup.opened': 'opened', 'signup.closed': 'closed',
}
const FIELDS: Record<string, string> = { name: 'name', city: 'city', gstin: 'GSTIN', kind: 'kind of business', ends_on: 'paid until', max_users: 'most people', max_projects: 'most projects', bill_limit: 'bill photos', admin_note: 'our note', stages: 'project stages' }

export function LogList({ list, company }: { list: LogRow[]; company?: boolean }) {
  if (!list.length) return <p className="py-3 text-mute">Nothing yet.</p>
  return (
    <ul className="divide-y divide-line">{list.map((l) => {
      const changed = Array.isArray(l.details?.changed) ? (l.details.changed as string[]).map((k) => FIELDS[k] ?? k).join(', ') : ''
      return (
        <li key={l.id} className="py-3">
          <p><b className="font-medium">{l.admin ?? (l.action === 'company.signed_up' ? l.subject : 'Server')}</b> {DID[l.action] ?? l.action}{l.action === 'company.updated' ? ` ${changed}` : l.action !== 'company.signed_up' && l.subject && ` ${l.subject}`}</p>
          {typeof l.details?.reason === 'string' && <p className="text-[15px]">Reason: {l.details.reason}</p>}
          <p className="text-sm text-mute">{company && l.company && l.business_id && <><Link to={`/admin/companies/${l.business_id}`} className="font-medium text-ember">{l.company}</Link>, </>}{longDay(l.created_at)} {time(l.created_at)}</p>
        </li>
      )
    })}</ul>
  )
}

export function History() {
  const q = useQuery({ queryKey: ['admin', 'logs'], queryFn: () => admin<LogRow[]>('GET', '/logs') })
  return <div className="mx-auto grid w-full max-w-3xl gap-6"><h1 className="text-4xl font-semibold tracking-tight">History</h1><Load q={q}>{(list) => <Card className="p-6"><LogList list={list} company /></Card>}</Load></div>
}
