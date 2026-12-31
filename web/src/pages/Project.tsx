import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, FileText, Pencil } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { get } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useT } from '../lib/i18n'
import type { ProjectDetail } from '../lib/types'
import { IconButton, Load, Sheet } from '../ui/kit'
import { ProjectForm } from './Projects'
import { ContractsTab } from './project/Contracts'
import { ChecksTab, MachinesTab, StaffTab } from './project/Modules'
import { ClientTab } from './project/ClientTab'
import { Documents } from './project/Documents'
import { Issues, Photos, Reports } from './project/Field'
import { Labour } from './project/Labour'
import { MaterialsTab } from './project/Materials'
import { Money } from './project/Money'
import { OverviewTab } from './project/OverviewTab'
import { Summary } from './project/Summary'
import { Tasks } from './project/Tasks'

export default function ProjectPage() {
  const { id = '', tab = 'overview' } = useParams()
  const { can, has } = useAuth()
  const t = useT()
  const go = useNavigate()
  const [editing, setEditing] = useState(false)
  const strip = useRef<HTMLDivElement>(null)
  const q = useQuery({ queryKey: ['project', +id], queryFn: () => get<ProjectDetail>(`/projects/${id}`) })
  useEffect(() => { strip.current?.querySelector('[aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest' }) }, [tab, q.data])

  const quotes = has('quotes') && can('income.view')
  const orders = has('subcontracts') && can('finance.view')
  const tabs = [
    ['overview', 'Overview'], has('tasks') && ['tasks', 'Tasks'], has('reports') && ['reports', 'Reports'], can('finance.view', 'expense.submit') && ['money', 'Money'], (quotes || orders) && ['quotes', quotes ? 'Quotations' : 'Work orders'],
    has('materials') && ['materials', 'Materials'], can('labour.mark', 'labour.wages') && ['labour', 'Labour'], has('issues') && ['issues', 'Issues'], has('checklists') && ['checks', 'Checks'], has('machines') && ['machines', 'Machines'],
    has('reports') && ['photos', 'Photos'], has('documents') && ['documents', 'Documents'], has('check_in') && can('project.manage') && ['staff', 'Check-ins'], can('portal.manage') && ['client', 'Client'],
  ].filter(Boolean) as [string, string][]

  return (
    <Load q={q} rows={3}>
      {(p) => tab === 'summary' ? <Summary p={p} /> : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
          <div className={clsx('flex items-center gap-3 pt-1', tab === 'quotes' && 'no-print')}>
            <IconButton icon={ArrowLeft} label={t('All projects')} onClick={() => go('/projects')} />
            <div className="min-w-0 flex-1"><h1 className="truncate text-2xl font-semibold tracking-tight md:text-3xl">{p.name}</h1><p className="truncate text-[15px] text-mute">{[p.client_name, p.location].filter(Boolean).join(', ')}</p></div>
            <Link to={`/projects/${id}/summary`} aria-label={t('Project report')} title={t('Project report')} className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-white transition hover:bg-sunk"><FileText className="size-5" /></Link>
            {can('project.manage') && <IconButton icon={Pencil} label={t('Edit project')} onClick={() => setEditing(true)} />}
          </div>
          <div ref={strip} className="no-bar no-print sticky top-2 z-20 -mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
            <nav aria-label={t('Project sections')} className="flex w-max gap-1 rounded-full bg-white/95 p-1 shadow-card backdrop-blur">
              {tabs.map(([k, label]) => (
                <Link key={k} to={`/projects/${id}/${k}`} replace aria-current={tab === k ? 'page' : undefined} className={clsx('relative flex h-11 items-center rounded-full px-4 text-[15px] font-medium transition-colors', tab === k ? 'text-white' : 'text-mute hover:text-ink')}>
                  {tab === k && <motion.span layoutId="ptab" className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 480, damping: 40 }} />}<span className="relative">{t(label)}</span>
                </Link>
              ))}
            </nav>
          </div>
          {!tabs.some(([k]) => k === tab) && <Navigate to={`/projects/${id}`} replace />}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} className="min-w-0">
              {tab === 'overview' && <OverviewTab p={p} />}
              {tab === 'tasks' && has('tasks') && <Tasks p={p} />}
              {tab === 'reports' && has('reports') && <Reports p={p} />}
              {tab === 'money' && <Money p={p} />}
              {tab === 'materials' && has('materials') && <MaterialsTab p={p} />}
              {tab === 'labour' && <Labour p={p} />}
              {tab === 'issues' && has('issues') && <Issues p={p} />}
              {tab === 'photos' && has('reports') && <Photos p={p} />}
              {tab === 'documents' && has('documents') && <Documents p={p} />}
              {tab === 'quotes' && (quotes || orders) && <ContractsTab p={p} />}
              {tab === 'checks' && has('checklists') && <ChecksTab p={p} />}
              {tab === 'machines' && has('machines') && <MachinesTab p={p} />}
              {tab === 'staff' && has('check_in') && can('project.manage') && <StaffTab p={p} />}
              {tab === 'client' && can('portal.manage') && <ClientTab p={p} />}
            </motion.div>
          </AnimatePresence>
          <Sheet open={editing} onClose={() => setEditing(false)} title={t('Edit project')}><ProjectForm project={p} members={p.members.map((m) => m.id)} onDone={() => setEditing(false)} /></Sheet>
        </div>
      )}
    </Load>
  )
}
