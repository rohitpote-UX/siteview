import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { ShieldCheck } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { admin, adminSession, type AdminMe } from '../../lib/admin'
import { Button, Card, Field, useToast } from '../../ui/kit'
import { Logo } from '../../ui/Shell'
import { Companies } from './Companies'
import { MyBusiness } from './MyBusiness'
import { Payments } from './Payments'
import { Plans } from './Plans'
import { CompanyPage } from './Company'
import { NewCompany } from './NewCompany'
import { History, Staff } from './Staff'

export const useAdmin = () => useSyncExternalStore(adminSession.subscribe, adminSession.get)

/** The panel for the people who run Site View. It sets companies up and shows what they pay us. It never shows their projects or money. */
export default function Admin() {
  const s = useAdmin()
  const qc = useQueryClient()
  useEffect(() => { document.title = 'Site View admin'; return () => { document.title = 'Site View' } }, [])
  // Role changes made by a colleague show without signing in again.
  const me = useQuery({ queryKey: ['admin', 'me'], queryFn: () => admin<AdminMe>('GET', '/me'), enabled: !!s })
  useEffect(() => { if (!s) qc.removeQueries({ queryKey: ['admin'] }) }, [s, qc])
  if (!s) return <SignIn />
  const who = me.data ?? s.admin
  const full = who.role === 'full'
  const nav = [...(full ? [['/admin', 'My business'], ['/admin/companies', 'Companies'], ['/admin/payments', 'Payments'], ['/admin/plans', 'Plans']] : [['/admin', 'Companies']]), ...(full ? [['/admin/team', 'Our team'], ['/admin/history', 'History']] : []), ['/admin/account', 'My account']]
  return (
    <div className="min-h-dvh bg-ground">
      <header className="bg-ink text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 md:px-8">
          <span className="flex items-center gap-3"><Logo /><span className="rounded-full bg-white/15 px-3 py-1 text-sm font-medium">Admin</span></span>
          <nav aria-label="Admin" className="no-bar flex max-w-full gap-1 overflow-x-auto max-md:order-3 max-md:w-full">
            {nav.map(([to, label]) => <NavLink key={to} to={to} end={to === '/admin'} className={({ isActive }) => clsx('flex h-11 shrink-0 items-center rounded-full px-4 text-[15px] font-medium transition-colors', isActive ? 'bg-white text-ink' : 'text-white/75 hover:text-white')}>{label}</NavLink>)}
          </nav>
          <span className="ml-auto text-sm text-white/75">{who.name}</span>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 pb-24 md:px-8">
        <Routes>
          <Route path="/admin" element={full ? <MyBusiness /> : <Companies full={full} />} />
          <Route path="/admin/companies" element={<Companies full={full} />} />
          {full && <Route path="/admin/payments" element={<Payments />} />}
          {full && <Route path="/admin/plans" element={<Plans />} />}
          <Route path="/admin/new" element={<NewCompany />} />
          <Route path="/admin/companies/:id" element={<CompanyPage full={full} />} />
          {full && <Route path="/admin/team" element={<Staff me={who} />} />}
          {full && <Route path="/admin/history" element={<History />} />}
          <Route path="/admin/account" element={<Account who={who} />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </main>
    </div>
  )
}

function SignIn() {
  const [f, set] = useState({ email: '', password: '' })
  const m = useMutation({ mutationFn: () => admin<{ token: string; admin: AdminMe }>('POST', '/login', f), onSuccess: (r) => adminSession.set(r) })
  return (
    <div className="grid min-h-dvh place-items-center bg-ink p-5">
      <Card className="w-full max-w-md p-7">
        <Logo />
        <h1 className="mt-6 text-3xl font-semibold tracking-tight">Admin sign in</h1>
        <p className="mt-2 mb-6 text-mute">For the Site View team only. Companies sign in on the normal page.</p>
        <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
          <Field label="Email"><input className="field" type="email" autoComplete="username" required value={f.email} onChange={(e) => set({ ...f, email: e.target.value })} /></Field>
          <Field label="Password"><input className="field" type="password" autoComplete="current-password" required value={f.password} onChange={(e) => set({ ...f, password: e.target.value })} /></Field>
          {m.error && <p role="alert" className="rounded-2xl bg-badbg px-4 py-3 text-bad">{m.error.message}</p>}
          <Button type="submit" icon={ShieldCheck} busy={m.isPending}>Sign in</Button>
        </form>
      </Card>
    </div>
  )
}

function Account({ who }: { who: AdminMe }) {
  const toast = useToast()
  const [pw, set] = useState({ current_password: '', password: '' })
  const m = useMutation({ mutationFn: () => admin('POST', '/password', pw), onSuccess: () => { toast('Password changed. Other devices are signed out.'); set({ current_password: '', password: '' }) }, onError: (e) => toast(e.message, 'bad') })
  const out = useMutation({ mutationFn: () => admin('POST', '/logout', {}), onSettled: () => adminSession.set(null) })
  return (
    <div className="mx-auto grid max-w-lg gap-5">
      <h1 className="text-4xl font-semibold tracking-tight">My account</h1>
      <Card className="p-6"><p className="text-xl font-semibold">{who.name}</p><p className="text-mute">{who.email}</p><p className="mt-1 text-[15px] text-mute">{ROLE[who.role]}</p></Card>
      <Card className="p-6"><form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
        <h2 className="text-lg font-semibold">Change password</h2>
        <Field label="Current password"><input className="field" type="password" autoComplete="current-password" required value={pw.current_password} onChange={(e) => set({ ...pw, current_password: e.target.value })} /></Field>
        <Field label="New password" hint="At least 12 characters."><input className="field" type="password" autoComplete="new-password" minLength={12} required value={pw.password} onChange={(e) => set({ ...pw, password: e.target.value })} /></Field>
        <Button type="submit" busy={m.isPending}>Change password</Button>
      </form></Card>
      <Button tone="line" busy={out.isPending} onClick={() => out.mutate()}>Sign out</Button>
    </div>
  )
}

export const ROLE: Record<string, string> = { full: 'Full admin: everything, including our revenue, our team, owner passwords and closing a company', setup: 'Setup: adds companies and switches features' }
