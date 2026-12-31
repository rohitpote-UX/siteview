import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { Copy, HardHat, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { AddWorker } from '../forms/Attendance'
import { FormBody } from '../forms/forms'
import { get, send } from '../lib/api'
import { useAuth } from '../lib/auth'
import { inr } from '../lib/format'
import { t, useT } from '../lib/i18n'
import type { Project, Role, Worker } from '../lib/types'
import { Avatar, Button, Card, Choice, Empty, Field, Load, Sheet, Tabs, useToast } from '../ui/kit'

interface Mate { id: number; name: string; role: Role; is_active: boolean; email?: string; phone?: string | null; permission_overrides?: Record<string, boolean> | null; abilities?: string[]; project_ids?: number[] }
export const ROLES: Record<string, [string, string]> = {
  owner: ['Owner', 'Sees and does everything'], admin: ['Admin', 'Runs the company with the owner'], manager: ['Project manager', 'Runs assigned projects, people and materials'], engineer: ['Engineer', 'Tasks, drawings, quality and reports'],
  supervisor: ['Supervisor', 'Daily report, attendance, photos, requests'], accountant: ['Accountant', 'Bills, payments and client money'], purchase: ['Purchase', 'Approves and orders materials'], storekeeper: ['Storekeeper', 'Receives and issues stock'], client: ['Client', 'Sees only what you publish'],
}
const SWITCHES: [string, string][] = [['income.view', 'See client money and contract value'], ['finance.view', 'See project costs and budgets'], ['finance.approve', 'Approve bills'], ['material.approve', 'Approve and order material'], ['labour.wages', 'See wages'], ['portal.manage', 'Publish to the client'], ['project.all', 'Open every project']]

export default function Team() {
  const t = useT()
  const { can } = useAuth()
  const [tab, setTab] = useState<'logins' | 'workers'>('logins')
  const [sheet, setSheet] = useState<Mate | 'new' | 'worker' | null>(null)
  const team = useQuery({ queryKey: ['team'], queryFn: () => get<Mate[]>('/team') })
  const workers = useQuery({ queryKey: ['workers'], queryFn: () => get<Worker[]>('/workers'), enabled: can('labour.mark', 'labour.wages') })
  const manage = can('team.manage')
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2"><h1 className="text-4xl font-semibold tracking-tight">{t('Team')}</h1>
        {tab === 'logins' ? manage && <Button icon={UserPlus} onClick={() => setSheet('new')}>{t('Add person')}</Button> : <Button icon={UserPlus} onClick={() => setSheet('worker')}>{t('Add worker')}</Button>}</div>
      {can('labour.mark', 'labour.wages') && <Tabs value={tab} onChange={setTab} className="justify-self-start" items={[{ id: 'logins', label: t('People with a login') }, { id: 'workers', label: t('Workers') }]} />}
      {tab === 'logins' ? <Load q={team}>{(list) => <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{list.map((u) => {
        const body = <><Avatar name={u.name} /><span className="min-w-0 flex-1"><b className="block truncate font-semibold">{u.name}</b><span className="block truncate text-[15px] text-mute">{t(ROLES[u.role][0])}{!u.is_active && t(', login switched off')}</span></span></>
        const cls = clsx('flex w-full items-center gap-4 rounded-card bg-white p-5 text-left shadow-card', !u.is_active && 'opacity-60')
        return <li key={u.id}>{manage && u.role !== 'owner' ? <button type="button" onClick={() => setSheet(u)} className={clsx(cls, 'transition hover:shadow-lift')}>{body}</button> : <div className={cls}>{body}</div>}</li> })}</ul>}</Load>
        : <Load q={workers}>{(list) => list.length ? <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{list.map((w) => <li key={w.id} className="flex items-center gap-4 rounded-card bg-white p-5 shadow-card"><Avatar name={w.name} /><span className="min-w-0 flex-1"><b className="block truncate font-semibold">{w.name}</b><span className="text-[15px] text-mute">{t(w.skill)}{w.daily_wage !== undefined && t(', {0} a day', inr(w.daily_wage))}</span></span>{w.balance !== undefined && <span className="shrink-0 text-right"><b className="block font-semibold tabular-nums">{inr(Math.abs(w.balance))}</b><span className="text-sm text-mute">{w.balance > 0 ? t('to pay') : w.balance < 0 ? t('advance') : t('settled')}</span></span>}</li>)}</ul> : <Card><Empty icon={HardHat} title={t('No workers yet')}>{t('Add each worker once and mark them at any site.')}</Empty></Card>}</Load>}
      <Sheet open={!!sheet} onClose={() => setSheet(null)} title={sheet === 'new' ? t('Add person') : sheet === 'worker' ? t('Add worker') : sheet?.name ?? ''}>{sheet === 'worker' ? <AddWorker onDone={() => setSheet(null)} /> : sheet && <MateForm key={sheet === 'new' ? 0 : sheet.id} mate={sheet === 'new' ? null : sheet} onDone={() => setSheet(null)} />}</Sheet>
    </div>
  )
}

function MateForm({ mate, onDone }: { mate: Mate | null; onDone: () => void }) {
  const toast = useToast()
  const { user, can } = useAuth()
  const projects = useQuery({ queryKey: ['projects'], queryFn: () => get<Project[]>('/projects') })
  const [f, set] = useState({ name: mate?.name ?? '', email: mate?.email ?? '', phone: mate?.phone ?? '', role: (mate?.role ?? 'supervisor') as string })
  const [where, setWhere] = useState<number[]>(mate?.project_ids ?? [])
  const [over, setOver] = useState<Record<string, boolean>>(mate?.permission_overrides ?? {})
  const [made, setMade] = useState<string | null>(null)
  const m = useMutation({
    mutationFn: (active?: boolean) => { const body = { name: f.name, phone: f.phone || null, role: f.role, project_ids: where, permission_overrides: f.role === 'client' ? null : over }; return mate ? send<{ password?: string }>('PATCH', `/team/${mate.id}`, active === undefined ? body : { is_active: active }) : send<{ password?: string }>('POST', '/team', { ...body, email: f.email }) },
    onSuccess: (r) => { if (r.password) setMade(r.password); else { toast(t('Saved')); onDone() } }, onError: (e) => toast(e.message, 'bad'),
  })
  const reset = useMutation({ mutationFn: () => send<{ password: string }>('POST', `/team/${mate!.id}/password`), onSuccess: (r) => setMade(r.password), onError: (e) => toast(e.message, 'bad') })
  if (made) {
    const text = [mate ? t('Namaste {0}, here is your new Site View password.', f.name) : t('Namaste {0}, {1} has added you to Site View.', f.name, user!.business.name), location.origin, `${t('Email')}: ${f.email}`, `${t('Password')}: ${made}`, t('Please change the password after you sign in.')].join('\n')
    return <div className="grid gap-4"><p className="text-lg">{t('{0} can sign in now. Send them this. The password is shown only once.', f.name)}</p><pre className="rounded-card bg-white p-5 font-sans whitespace-pre-wrap">{text}</pre><Button tone="brand" icon={Copy} onClick={() => navigator.clipboard.writeText(text).then(() => toast(t('Copied')))}>{t('Copy message')}</Button><Button tone="line" onClick={onDone}>{t('Done')}</Button></div>
  }
  const everywhere = ['admin', 'accountant', 'purchase'].includes(f.role) || over['project.all']
  // The server works out the final list for saved people. For a new person, only their explicit choices are shown.
  const isOn = (a: string) => over[a] ?? (mate && mate.role === f.role ? !!mate.abilities?.includes(a) : BASE[f.role]?.includes(a) ?? false)
  return (
    <FormBody onSubmit={() => m.mutate(undefined)} busy={m.isPending} label={mate ? t('Save changes') : t('Create login')} disabled={!f.name.trim() || (!mate && !f.email)}>
      <Field label={t('Name')}><input className="field" required value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} /></Field>
      {!mate && <Field label={t('Email')} hint={t('They sign in with this.')}><input className="field" type="email" required value={f.email} onChange={(e) => set({ ...f, email: e.target.value })} /></Field>}
      <Field label={t('Phone')}><input className="field" type="tel" value={f.phone} onChange={(e) => set({ ...f, phone: e.target.value })} /></Field>
      <div><Choice label={t('Role')} value={f.role} onChange={(v) => { set({ ...f, role: v }); setOver({}) }} items={Object.entries(ROLES).filter(([k]) => k !== 'owner').map(([id, [label]]) => ({ id, label }))} /><p className="mt-2 text-[15px] text-mute">{t(ROLES[f.role][1])}</p></div>
      {!everywhere && <fieldset><legend className="mb-2 text-[15px] font-medium">{t('Which projects?')}</legend><div className="grid gap-1">{projects.data?.map((p) => <label key={p.id} className="flex min-h-12 items-center gap-3 rounded-2xl bg-white px-4"><input type="checkbox" className="size-5 accent-[#d94800]" checked={where.includes(p.id)} onChange={(e) => setWhere(e.target.checked ? [...where, p.id] : where.filter((x) => x !== p.id))} />{p.name}</label>)}</div></fieldset>}
      {f.role !== 'client' && <details className="rounded-card bg-white p-4"><summary className="min-h-8 cursor-pointer font-medium">{t('Fine-tune access')}</summary><div className="mt-2 grid gap-1">{SWITCHES.filter(([a]) => can(a)).map(([a, label]) => <label key={a} className="flex min-h-12 items-center justify-between gap-3">{t(label)}<input type="checkbox" role="switch" className="size-6 accent-[#d94800]" checked={isOn(a)} onChange={(e) => setOver({ ...over, [a]: e.target.checked })} /></label>)}</div></details>}
      {mate?.is_active && <Button tone="line" busy={reset.isPending} onClick={() => { if (confirm(t('Give {0} a new password? Their old one stops working and they are signed out everywhere.', mate.name))) reset.mutate() }}>{t('They forgot their password')}</Button>}
      {mate && <Button tone={mate.is_active ? 'bad' : 'line'} disabled={m.isPending} onClick={() => { if (!mate.is_active || confirm(t(`Switch off {0}'s login? They are signed out everywhere. Their records stay.`, mate.name))) m.mutate(!mate.is_active) }}>{mate.is_active ? t('Switch off login') : t('Switch login back on')}</Button>}
    </FormBody>
  )
}
/** Mirrors api/config/siteview.php, only for showing the switches before a login exists. The server decides. */
const BASE: Record<string, string[]> = { admin: SWITCHES.map(([a]) => a), manager: ['finance.view', 'material.approve', 'labour.wages', 'portal.manage'], accountant: ['income.view', 'finance.view', 'labour.wages', 'project.all'], purchase: ['material.approve', 'project.all'] }
