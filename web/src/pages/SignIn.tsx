import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useSignup } from '../lib/signup'
import { t, setLang, useLang } from '../lib/i18n'
import type { Lang } from '../lib/types'
import { Building } from '../ui/Building'
import { Button, Choice, Field } from '../ui/kit'
import { Logo } from '../ui/Shell'

const DEMO = [['owner', 'Owner'], ['manager', 'Project manager'], ['engineer', 'Engineer'], ['supervisor', 'Supervisor'], ['accounts', 'Accountant'], ['purchase', 'Purchase'], ['store', 'Storekeeper'], ['client', 'Homeowner']]

export default function SignIn({ register }: { register?: boolean }) {
  const { signIn } = useAuth()
  const go = useNavigate()
  const signup = useSignup()
  const lang = useLang()
  const [f, set] = useState({ business: '', city: '', name: '', email: '', password: '' })
  const [err, setErr] = useState<ApiError | Error | null>(null)
  const [busy, setBusy] = useState(false)
  const field = (k: string) => (err instanceof ApiError ? err.fields[k]?.[0] : undefined)

  async function enter(body: object, path: '/login' | '/register') {
    setBusy(true); setErr(null)
    try { await signIn(path, body); go('/', { replace: true }) } catch (e) { setErr(e as Error) } finally { setBusy(false) }
  }
  const input = (k: keyof typeof f, extra: object) => <input className="field" required value={f[k]} onChange={(e) => set({ ...f, [k]: e.target.value })} aria-invalid={!!field(k)} {...extra} />

  if (register && signup === false) return <Navigate to="/login" replace />

  return (
    <div className="grid min-h-dvh warmth lg:grid-cols-[1.1fr_1fr]">
      <div className="hidden flex-col justify-between p-10 lg:flex">
        <Link to="/" className="self-start"><Logo /></Link>
        <Building floors={4} progress={64} className="mx-auto max-h-[56vh] w-full max-w-lg" />
        <p className="text-3xl leading-tight font-semibold tracking-tight">{t('Every project. Every rupee.')}<br />{t('Every update. Under control.')}</p>
      </div>
      <div className="flex flex-col justify-center px-5 py-8 lg:m-4 lg:rounded-[36px] lg:bg-white lg:px-14 lg:shadow-card">
        <div className="mx-auto w-full max-w-md">
          <Link to="/" className="mb-10 inline-block lg:hidden"><Logo /></Link>
          <h1 className="text-4xl font-semibold tracking-tight">{register ? t('Set up your company') : t('Sign in')}</h1>
          <p className="mt-2 mb-8 text-mute">{register ? t('It takes about a minute. You can add your first site right after.') : t('Use the email your company gave you. Forgot your password? Your owner can reset it from Team.')}</p>
          <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); enter(register ? { ...f, language: lang } : { email: f.email, password: f.password }, register ? '/register' : '/login') }}>
            {register && <>
              <Field label={t('Company name')} error={field('business')}>{input('business', { autoComplete: 'organization' })}</Field>
              <Field label={t('City')}>{input('city', { required: false })}</Field>
              <Field label={t('Your name')} error={field('name')}>{input('name', { autoComplete: 'name' })}</Field>
              <Choice label={t('Language')} value={lang} onChange={(v: Lang) => setLang(v)} items={[{ id: 'en', label: 'English' }, { id: 'mr', label: 'मराठी' }, { id: 'hi', label: 'हिन्दी' }]} />
            </>}
            <Field label={t('Email')} error={field('email')}>{input('email', { type: 'email', autoComplete: 'email' })}</Field>
            <Field label={t('Password')} error={field('password')} hint={register && t('At least 8 characters.')}>{input('password', { type: 'password', autoComplete: register ? 'new-password' : 'current-password', minLength: register ? 8 : undefined })}</Field>
            {err && !(err instanceof ApiError && Object.keys(err.fields).length) && <p role="alert" className="rounded-2xl bg-badbg px-4 py-3 text-bad">{err.message}</p>}
            <Button type="submit" busy={busy}>{register ? t('Create company') : t('Sign in')}</Button>
          </form>
          <p className="mt-6 text-mute">{register ? <>{t('Already have an account?')} <Link to="/login" className="font-medium text-ember underline underline-offset-4">{t('Sign in')}</Link></> : signup === false ? t('New here? Contact us and we will set up your company.') : <>{t('New here?')} <Link to="/start" className="font-medium text-ember underline underline-offset-4">{t('Set up your company')}</Link></>}</p>
          {import.meta.env.DEV && !register && (
            <div className="mt-8 rounded-card bg-sunk p-5"><p className="mb-3 text-[15px] font-medium">{t('Demo company: open it as')}</p><div className="flex flex-wrap gap-2">{DEMO.map(([k, label]) => <Button key={k} small tone="line" disabled={busy} onClick={() => enter({ email: `${k}@siteview.test`, password: 'siteview-demo' }, '/login')}>{t(label)}</Button>)}</div></div>
          )}
        </div>
      </div>
    </div>
  )
}
