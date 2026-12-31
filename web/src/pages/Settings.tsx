import { useMutation, useQuery } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { CheckCheck, Download, ListChecks, LogOut, Package, Truck, UserPlus, Users, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { download, get, send } from '../lib/api'
import { useAuth } from '../lib/auth'
import { db } from '../lib/db'
import { day, longDay, time } from '../lib/format'
import { t, setLang, useLang, useT } from '../lib/i18n'
import type { Lang } from '../lib/types'
import { BillReadingCard } from '../ui/BillReading'
import { Avatar, Button, Card, Choice, Field, Head, useToast } from '../ui/kit'
import { PushCard } from '../ui/Push'
import { ROLES } from './Team'

export function Account() {
  const { user, has, signOut, refresh } = useAuth()
  const lang = useLang()
  const toast = useToast()
  const [pw, setPw] = useState({ current_password: '', password: '' })
  const waiting = useLiveQuery(() => db.outbox.where('userId').equals(user!.id).count(), [user!.id]) ?? 0
  const save = useMutation({ mutationFn: (b: object) => send('PATCH', '/me', b), onSuccess: () => { refresh() }, onError: (e) => toast(e.message, 'bad') })
  return (
    <>
      <Card className="flex items-center gap-4 p-6"><Avatar name={user!.name} className="size-16! text-xl!" /><div className="min-w-0"><p className="truncate text-xl font-semibold">{user!.name}</p><p className="truncate text-mute">{t(ROLES[user!.role][0])}, {user!.business.name}</p><p className="truncate text-sm text-mute">{user!.email}</p></div></Card>
      {has('notifications') && <PushCard />}
      <Card className="p-6"><Choice label="Language / भाषा" value={lang} onChange={(v: Lang) => { setLang(v); save.mutate({ language: v }) }} items={[{ id: 'en', label: 'English' }, { id: 'mr', label: 'मराठी' }, { id: 'hi', label: 'हिन्दी' }]} /></Card>
      <Card className="p-6"><details><summary className="min-h-8 cursor-pointer font-semibold">{t('Change password')}</summary><form className="mt-4 grid gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(pw, { onSuccess: () => { toast(t('Password changed. Other devices are signed out.')); setPw({ current_password: '', password: '' }) } }) }}><Field label={t('Current password')}><input className="field" type="password" autoComplete="current-password" required value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} /></Field><Field label={t('New password')} hint={t('At least 8 characters.')}><input className="field" type="password" autoComplete="new-password" minLength={8} required value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} /></Field><Button type="submit" busy={save.isPending}>{t('Change password')}</Button></form></details></Card>
      <Button tone="line" icon={LogOut} onClick={() => { if (!waiting || confirm(t('{0} entries have not been sent yet. They stay on this phone and send when you sign in here again. Sign out?', waiting))) signOut() }}>{t('Sign out')}</Button>
    </>
  )
}

/** Chrome fires this once, early. Kept so the button in Settings can use it later. */
let installEvent: any = null
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e })

export default function Settings() {
  const t = useT()
  const { can, has, user } = useAuth()
  const toast = useToast()
  const [canInstall, setCanInstall] = useState(!!installEvent)
  useEffect(() => { const f = () => setCanInstall(true); addEventListener('beforeinstallprompt', f); return () => removeEventListener('beforeinstallprompt', f) }, [])
  const exp = useMutation({ mutationFn: () => download('/export', `siteview-export.zip`), onSuccess: () => toast(t('Your data is downloaded')), onError: (e) => toast(e.message, 'bad') })
  const audit = useQuery({ queryKey: ['audit'], queryFn: () => get<{ id: number; action: string; subject: string; created_at: string; project: string | null; user?: { name: string } }[]>('/audit'), enabled: can('audit.view') })
  const [more, setMore] = useState(false)
  const links = [can('finance.approve', 'material.approve') && ['/approvals', 'Approvals', CheckCheck], has('materials') && can('stock.manage', 'material.approve', 'finance.view') && ['/materials', 'Materials', Package], has('petty_cash') && can('expense.submit', 'finance.view') && ['/cash', 'Site cash', Wallet], has('machines') && ['/machines', 'Machines', Truck], has('leads') && can('project.manage') && ['/enquiries', 'Enquiries', UserPlus], has('checklists') && can('project.manage') && ['/checklists', 'Checklists', ListChecks], ['/team', 'Team', Users]].filter(Boolean) as [string, string, typeof Users][]
  return (
    <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
      <h1 className="pt-2 text-4xl font-semibold tracking-tight lg:col-span-2">{t('Settings')}</h1>
      <div className="grid gap-5">
        <nav aria-label={t('More')} className="grid grid-cols-3 gap-3 md:hidden">{links.map(([to, label, Icon]) => <Link key={to} to={to} className="grid justify-items-center gap-2 rounded-card bg-white p-4 text-[15px] font-medium shadow-card"><Icon className="size-6 text-ember" aria-hidden />{t(label)}</Link>)}</nav>
        <Account />
      </div>
      <div className="grid gap-5">
        {canInstall && <Card className="flex flex-wrap items-center justify-between gap-3 p-6"><span><b className="block font-semibold">{t('Put Site View on your home screen')}</b><span className="text-[15px] text-mute">{t('Opens like an app and works without signal.')}</span></span><Button small tone="brand" onClick={async () => { await installEvent?.prompt(); installEvent = null; setCanInstall(false) }}>{t('Install')}</Button></Card>}
        {has('checklists') && can('project.manage') && <Link to="/checklists" className="flex items-center gap-4 rounded-card bg-white p-6 font-semibold shadow-card max-md:hidden"><ListChecks className="size-6 text-ember" aria-hidden />{t('Checklists')}</Link>}
        {user!.role === 'owner' && has('bill_reading') && <BillReadingCard />}
        {user!.role === 'owner' && user!.business.ends_on && <Card className="p-6"><b className="block font-semibold">{t('Your plan runs until {0}', longDay(user!.business.ends_on))}</b><span className="text-[15px] text-mute">{t('After that you can still see and download everything. Contact us to continue.')}</span></Card>}
        {can('export.all') && <Card className="bg-linear-to-br from-[#ffe3d0] to-white p-6"><h2 className="text-2xl font-semibold tracking-tight">{t('Your data is yours.')}</h2><p className="mt-2 mb-5">{t('Download every record, photo, bill and drawing in one file. CSV sheets open in Excel. Do it whenever you like.')}</p><Button icon={Download} busy={exp.isPending} onClick={() => exp.mutate()}>{t('Download everything')}</Button></Card>}
        {!!audit.data?.length && <Card className="p-6"><Head title={t('Who changed what')} className="mb-2" /><ul className="divide-y divide-line">{audit.data.slice(0, more ? 200 : 8).map((a) => <li key={a.id} className="py-3"><p><b className="font-medium">{a.user?.name ?? t('Someone')}</b> {t(a.action.replace('.', ' ').replace(/_/g, ' '))}: {a.subject}</p><p className="text-sm text-mute">{[a.project, `${day(a.created_at)} ${time(a.created_at)}`].filter(Boolean).join(', ')}</p></li>)}</ul>{audit.data.length > 8 && <Button small tone="line" className="mt-3" onClick={() => setMore(!more)}>{more ? t('Show less') : t('Show more')}</Button>}</Card>}
      </div>
    </div>
  )
}
