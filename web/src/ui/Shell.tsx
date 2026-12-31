import clsx from 'clsx'
import { motion } from 'framer-motion'
import { Building2, CheckCheck, HardHat, House, IndianRupee, Package, Plus, Settings, Truck, UserPlus, Users, Wallet, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { QuickAdd } from '../forms/QuickAdd'
import { useAuth } from '../lib/auth'
import { useT } from '../lib/i18n'
import { Avatar, Button } from './kit'
import { PlanEnding } from './PlanEnding'
import { SyncChip } from './Sync'

export const Logo = ({ className, plain }: { className?: string; plain?: boolean }) => (
  <span className={clsx('flex items-center gap-2.5 text-xl font-semibold tracking-tight', className)}><img src="/icon.svg" alt="" className="size-9" />{!plain && 'Site View'}</span>
)

export function Shell({ children }: { children: ReactNode }) {
  const { user, can, has } = useAuth()
  const t = useT()
  const [adding, setAdding] = useState(false)
  const { pathname } = useLocation()
  const field = ['supervisor', 'engineer', 'storekeeper'].includes(user!.role)
  useEffect(() => { scrollTo(0, 0) }, [pathname.split('/').slice(0, 3).join('/')])

  const nav = [
    field ? { to: '/today', label: t('Today'), icon: HardHat } : { to: '/overview', label: t('Overview'), icon: House },
    { to: '/projects', label: t('Projects'), icon: Building2 },
    can('finance.view') && { to: '/finance', label: t('Finance'), icon: IndianRupee },
    has('materials') && can('stock.manage', 'material.approve', 'finance.view') && { to: '/materials', label: t('Materials'), icon: Package },
    can('finance.approve', 'material.approve') && { to: '/approvals', label: t('Approvals'), icon: CheckCheck },
    has('petty_cash') && can('expense.submit', 'finance.view') && { to: '/cash', label: t('Site cash'), icon: Wallet },
    has('machines') && can('project.manage', 'finance.record') && { to: '/machines', label: t('Machines'), icon: Truck },
    has('leads') && can('project.manage') && { to: '/enquiries', label: t('Enquiries'), icon: UserPlus },
    { to: '/team', label: t('Team'), icon: Users },
    { to: '/settings', label: t('Settings'), icon: Settings },
  ].filter(Boolean) as { to: string; label: string; icon: LucideIcon }[]
  // Four thumb-sized places on a phone, with add in the middle. The rest live under Settings.
  const bar = [nav[0], nav[1], ...nav.slice(2).filter((n) => ['/finance', '/materials'].includes(n.to)).slice(0, 1), nav[nav.length - 1]]
  if (bar.length < 4) bar.splice(2, 0, nav.find((n) => n.to === '/team')!)

  return (
    <div className="min-h-dvh warmth">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-ink focus:px-5 focus:py-3 focus:text-white">{t('Skip to content')}</a>
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-22 flex-col items-center gap-6 p-4 md:flex xl:w-60 xl:items-stretch xl:p-5">
        <Link to="/" aria-label={t('Site View home')} className="rounded-xl"><Logo className="hidden xl:flex" /><Logo plain className="xl:hidden" /></Link>
        <nav aria-label={t('Main')} className="no-bar grid min-h-0 content-start gap-1 overflow-y-auto">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} title={t(n.label)} className={({ isActive }) => clsx('relative flex h-12 w-12 items-center justify-center gap-3 rounded-2xl font-medium transition-colors xl:w-auto xl:justify-start xl:px-4', isActive ? 'text-white' : 'text-mute hover:text-ink')}>
              {({ isActive }) => <>{isActive && <motion.span layoutId="side" className="absolute inset-0 rounded-2xl bg-ink" transition={{ type: 'spring', stiffness: 480, damping: 40 }} />}<n.icon className="relative size-5.5" aria-hidden /><span className="relative"><span className="sr-only xl:not-sr-only">{t(n.label)}</span></span></>}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto grid justify-items-center gap-4 xl:justify-items-stretch">
          <Button tone="brand" icon={Plus} onClick={() => setAdding(true)} aria-label={t('Add')} className="max-xl:size-13 max-xl:px-0"><span className="hidden xl:inline">{t('Add')}</span></Button>
          <Link to="/settings" aria-label={`${user!.name}, ${t('Settings')}`} className="flex items-center gap-3 rounded-2xl"><Avatar name={user!.name} /><span className="hidden min-w-0 xl:block"><span className="block truncate font-medium">{user!.name}</span><span className="block truncate text-sm text-mute">{user!.business.name}</span></span></Link>
        </div>
      </aside>

      <div className="md:pl-22 xl:pl-60">
        <header className="no-print flex h-17 items-center justify-between gap-3 px-4 pt-[env(safe-area-inset-top)] md:h-15 md:px-8">
          <Link to="/" className="md:invisible"><Logo /></Link>
          <div className="flex items-center gap-2"><SyncChip /><Link to="/settings" aria-label={t('Settings')} className="rounded-full md:hidden"><Avatar name={user!.name} /></Link></div>
        </header>
        <main id="main" className="mx-auto max-w-7xl px-4 pb-32 md:px-8 md:pb-14"><PlanEnding />{children}</main>
      </div>

      <nav aria-label={t('Main')} className="no-print fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 grid h-18 grid-cols-5 items-center rounded-full bg-white/95 px-2 shadow-lift backdrop-blur md:hidden">
        {[bar[0], bar[1], null, bar[2], bar[3]].map((n) => n ? (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => clsx('grid h-14 place-content-center justify-items-center gap-0.5 rounded-full text-xs font-medium', isActive ? 'text-ember' : 'text-mute')}>
            {({ isActive }) => <><n.icon className="size-6" strokeWidth={isActive ? 2.4 : 1.9} aria-hidden />{t(n.label)}</>}
          </NavLink>
        ) : (
          <button key="add" type="button" aria-label={t('Add')} onClick={() => setAdding(true)} className="mx-auto grid size-15 place-items-center rounded-full bg-[#d94800] text-white shadow-lift transition active:scale-90"><Plus className="size-7" aria-hidden /></button>
        ))}
      </nav>
      <QuickAdd open={adding} onClose={() => setAdding(false)} />
    </div>
  )
}
