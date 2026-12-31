import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { useLang } from './lib/i18n'
import { Skeleton } from './ui/kit'
import { Shell } from './ui/Shell'

const Landing = lazy(() => import('./pages/Landing'))
const SignIn = lazy(() => import('./pages/SignIn'))
const Overview = lazy(() => import('./pages/Overview'))
const Today = lazy(() => import('./pages/Today'))
const Projects = lazy(() => import('./pages/Projects'))
const ProjectPage = lazy(() => import('./pages/Project'))
const Finance = lazy(() => import('./pages/Finance'))
const Party = lazy(() => import('./pages/Finance').then((m) => ({ default: m.PartyPage })))
const Operations = lazy(() => import('./pages/Operations'))
const Approvals = lazy(() => import('./pages/Approvals'))
const Team = lazy(() => import('./pages/Team'))
const Settings = lazy(() => import('./pages/Settings'))
const ClientApp = lazy(() => import('./pages/Client'))
const Machines = lazy(() => import('./pages/Machines'))
const Leads = lazy(() => import('./pages/Leads'))
const SiteCash = lazy(() => import('./pages/SiteCash'))
const Checklists = lazy(() => import('./pages/Checklists'))
/** Our own team's panel. A separate login, a separate token and separate code, loaded only at /admin. */
const Admin = lazy(() => import('./pages/admin/Admin'))

const FIELD = ['supervisor', 'engineer', 'storekeeper']

export default function App() {
  const admin = /^\/admin(\/|$)/.test(useLocation().pathname)
  return admin ? <Suspense fallback={<div className="min-h-dvh bg-ground" />}><Admin /></Suspense> : <Site />
}

function Site() {
  const { user, can, has } = useAuth()
  useLang() // Changing the language redraws every screen from here.
  const go = useNavigate()
  // A tapped notification, passed on by the worker (sw.ts) when the app is already open.
  useEffect(() => {
    const f = (e: MessageEvent) => { if (typeof e.data?.go === 'string' && /^\/(?!\/)/.test(e.data.go)) go(e.data.go) }
    navigator.serviceWorker?.addEventListener('message', f)
    return () => navigator.serviceWorker?.removeEventListener('message', f)
  }, [go])
  const wait = <div className="mx-auto max-w-6xl p-5 pt-24"><Skeleton /></div>

  if (!user) {
    return <Suspense fallback={<div className="min-h-dvh warmth" />}><Routes><Route path="/" element={<Landing />} /><Route path="/login" element={<SignIn />} /><Route path="/start" element={<SignIn register />} /><Route path="*" element={<Navigate to="/login" replace />} /></Routes></Suspense>
  }
  if (user.role === 'client') return <Suspense fallback={wait}><Routes><Route path="/*" element={<ClientApp />} /></Routes></Suspense>

  const home = FIELD.includes(user.role) ? '/today' : '/overview'
  return (
    <Shell>
      <Suspense fallback={<Skeleton />}>
        <Routes>
          <Route path="/overview" element={<Overview />} />
          <Route path="/today" element={<Today />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:id/:tab?" element={<ProjectPage />} />
          {can('finance.view') && <Route path="/finance" element={<Finance />} />}
          {can('finance.view') && <Route path="/finance/party/:id" element={<Party />} />}
          {has('materials') && can('stock.manage', 'material.approve', 'finance.view') && <Route path="/materials" element={<Operations />} />}
          {can('finance.approve', 'material.approve') && <Route path="/approvals" element={<Approvals />} />}
          {has('machines') && <Route path="/machines" element={<Machines />} />}
          {has('leads') && can('project.manage') && <Route path="/enquiries" element={<Leads />} />}
          {has('petty_cash') && <Route path="/cash" element={<SiteCash />} />}
          {has('checklists') && can('project.manage') && <Route path="/checklists" element={<Checklists />} />}
          <Route path="/team" element={<Team />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to={home} replace />} />
        </Routes>
      </Suspense>
    </Shell>
  )
}
