import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { Building2, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { admin, type Catalogue, type CompanyRow, type State } from '../../lib/admin'
import { daysUntil, longDay, today } from '../../lib/format'
import { Button, Card, Empty, Field, Load, Tabs, useToast } from '../../ui/kit'
import { callText } from './Diary'

export const useCatalogue = () => useQuery({ queryKey: ['admin', 'catalogue'], queryFn: () => admin<Catalogue>('GET', '/catalogue') })

const STATE: Record<State, [string, string]> = { active: ['Active', 'bg-goodbg text-good'], read_only: ['Read-only', 'bg-warnbg text-warn'], closed: ['Closed', 'bg-sunk text-mute'] }
export const StateChip = ({ s }: { s: State }) => <span className={clsx('inline-flex h-7 items-center rounded-full px-3 text-[13px] font-medium whitespace-nowrap', STATE[s][1])}>{STATE[s][0]}</span>

export const TestChip = () => <span className="ml-2 inline-flex h-6 items-center rounded-full bg-sunk px-2.5 text-[13px] font-medium text-mute">Test</span>

/** "Today", "3 days ago". Used to notice a client who has stopped using the app. */
export const ago = (s: string | null) => { if (!s) return 'Never'; const d = -daysUntil(s); return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago` }
const ending = (c: CompanyRow) => c.state === 'active' && !!c.ends_on && daysUntil(c.ends_on) <= 30
const quiet = (c: CompanyRow) => c.state === 'active' && (c.last_seen ? daysUntil(c.last_seen) < -14 : daysUntil(c.created_at) < -7)

const toCall = (c: CompanyRow) => !!c.next_call_on && c.next_call_on <= today()
const starting = (c: CompanyRow) => c.state === 'active' && !!c.start.next && daysUntil(c.created_at) > -60
const SHOW = { all: () => true, call: toCall, start: starting, ending, quiet, off: (c: CompanyRow) => c.state !== 'active' }

export function Companies({ full }: { full: boolean }) {
  const go = useNavigate()
  const q = useQuery({ queryKey: ['admin', 'companies'], queryFn: () => admin<CompanyRow[]>('GET', '/companies') })
  const cat = useCatalogue()
  const [find, setFind] = useState('')
  const [show, setShow] = useState<keyof typeof SHOW>('all')
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4"><h1 className="text-4xl font-semibold tracking-tight">Companies</h1><Button tone="brand" icon={Plus} onClick={() => go('/admin/new')}>Add a company</Button></div>
      <Load q={q}>{(all) => {
        const list = all.filter((c) => SHOW[show](c) && `${c.name} ${c.city ?? ''} ${c.owner?.name ?? ''} ${c.owner?.phone ?? ''}`.toLowerCase().includes(find.trim().toLowerCase()))
        const n = (f: (c: CompanyRow) => boolean) => all.filter(f).length
        return <>
          <div className="flex flex-wrap items-center gap-3">
            <label className="relative min-w-0 flex-1 basis-64"><span className="sr-only">Find a company</span><Search className="absolute top-1/2 left-4 size-5 -translate-y-1/2 text-mute" aria-hidden /><input className="field bg-white pl-12" type="search" placeholder="Company, city, owner or phone" value={find} onChange={(e) => setFind(e.target.value)} /></label>
            <Tabs value={show} onChange={setShow} items={[{ id: 'all', label: 'All', count: all.length }, { id: 'call', label: 'To call', count: n(toCall) }, { id: 'start', label: 'Getting started', count: n(starting) }, { id: 'ending', label: 'Ending soon', count: n(ending) }, { id: 'quiet', label: 'Gone quiet', count: n(quiet) }, { id: 'off', label: 'Not active', count: n((c) => c.state !== 'active') }]} />
          </div>
          {list.length ? (
            <Card className="overflow-x-auto">
              <table className="w-full text-left text-[15px]">
                <thead className="text-sm text-mute max-lg:hidden"><tr>{['Company', 'Owner', 'State', 'People', 'Projects', 'Entries, 30 days', 'Last used', 'Paid until'].map((h) => <th key={h} scope="col" className="px-5 pt-4 pb-2 font-medium">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">
                  {list.map((c) => (
                    <tr key={c.id} className="relative transition hover:bg-sunk max-lg:grid max-lg:grid-cols-2 max-lg:gap-x-4 max-lg:gap-y-1 max-lg:px-5 max-lg:py-4 lg:[&>td]:px-5 lg:[&>td]:py-4">
                      <td className="max-lg:col-span-2"><Link to={`/admin/companies/${c.id}`} className="text-base font-semibold after:absolute after:inset-0">{c.name}</Link>{c.is_test && <TestChip />}<span className="block text-mute">{[c.kind && cat.data?.kinds[c.kind]?.name, c.city].filter(Boolean).join(', ') || 'Not set up by us yet'}</span>{toCall(c) && <span className="block font-medium text-warn">{callText(c.next_call_on!)}</span>}{starting(c) && <span className="block text-mute">Getting started, {c.start.done} of {c.start.total}</span>}</td>
                      <td>{c.owner?.name}<span className="block text-mute">{c.owner?.phone}</span></td>
                      <td className="max-lg:text-right"><StateChip s={c.state} /></td>
                      <td className="tabular-nums"><span className="text-mute lg:hidden">People </span>{c.users}{c.clients > 0 && <span className="text-mute"> + {c.clients} {c.clients === 1 ? 'client' : 'clients'}</span>}</td>
                      <td className="tabular-nums"><span className="text-mute lg:hidden">Projects </span>{c.projects}</td>
                      <td className="tabular-nums"><span className="text-mute lg:hidden">Entries, 30 days </span>{c.changes_30}</td>
                      <td className={clsx(quiet(c) && 'font-medium text-warn')}><span className="font-normal text-mute lg:hidden">Last used </span>{ago(c.last_seen)}</td>
                      <td className={clsx('whitespace-nowrap', ending(c) && 'font-medium text-warn')}><span className="font-normal text-mute lg:hidden">Paid until </span>{c.ends_on ? longDay(c.ends_on) : 'No end date'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          ) : <Card><Empty icon={Building2} title={all.length ? 'No company matches' : 'No companies yet'}>{all.length ? 'Try another word or tab.' : 'Add your first client. It takes about two minutes.'}</Empty></Card>}
          {full && cat.data && <><SignUp open={cat.data.signup} /><OurPhone now={cat.data.support_phone} /></>}
        </>
      }}</Load>
    </div>
  )
}

/** Without it, a client whose plan is ending is told to contact us but not how. */
function OurPhone({ now }: { now: string | null }) {
  const toast = useToast()
  const [v, setV] = useState(now ?? '')
  const m = useMutation({ mutationFn: () => admin('PUT', '/settings', { support_phone: v.trim() || null }), onSuccess: () => toast('Saved'), onError: (e) => toast(e.message, 'bad') })
  return (
    <Card className="p-6"><form className="flex flex-wrap items-end justify-between gap-4" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
      <div className="max-w-xl flex-1 basis-72"><Field label="Phone number for clients" hint="Owners see it in the app when their plan is about to end, with buttons to call or send a WhatsApp message."><input className="field" type="tel" maxLength={20} placeholder="98220 12345" value={v} onChange={(e) => setV(e.target.value)} /></Field></div>
      <Button type="submit" tone="line" busy={m.isPending} disabled={v.trim() === (now ?? '')}>Save number</Button>
    </form></Card>
  )
}

function SignUp({ open }: { open: boolean }) {
  const toast = useToast()
  const m = useMutation({ mutationFn: () => admin('PUT', '/settings', { signup: !open }), onSuccess: () => toast(open ? 'Only our team can add companies now' : 'Anyone can set up a company from the website now'), onError: (e) => toast(e.message, 'bad') })
  return (
    <Card className="flex flex-wrap items-center justify-between gap-4 p-6">
      <span className="max-w-2xl"><b className="block font-semibold">Sign-up on the website is {open ? 'open' : 'closed'}</b><span className="text-[15px] text-mute">{open ? 'Anyone can create a company themselves. They get the basic features until you change them.' : 'New companies come only from this panel. The website asks people to contact you.'}</span></span>
      <Button tone="line" busy={m.isPending} onClick={() => m.mutate()}>{open ? 'Close sign-up' : 'Open sign-up'}</Button>
    </Card>
  )
}
