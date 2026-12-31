import { useMutation, useQuery } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { LogIn, LogOut, MapPin } from 'lucide-react'
import { useState } from 'react'
import { get, submit } from '../lib/api'
import { useAuth } from '../lib/auth'
import { db } from '../lib/db'
import { time, today } from '../lib/format'
import { useT } from '../lib/i18n'
import { here } from '../lib/place'
import type { Project } from '../lib/types'
import { Button, Card, useToast } from './kit'

interface Mine { project_id: number; in_at: string | null; out_at: string | null }

/** "I am here" and "I am leaving". Works without signal: the phone's time is kept and sent later. */
export function CheckIn({ projects }: { projects: Project[] }) {
  const t = useT()
  const toast = useToast()
  const { user } = useAuth()
  const q = useQuery({ queryKey: ['check-ins', today()], queryFn: () => get<Mine[]>('/check-ins') })
  const held = useLiveQuery(() => db.outbox.where('userId').equals(user!.id).filter((o) => o.status === 'waiting' && o.path.endsWith('/check-ins')).toArray(), [user!.id]) ?? []
  const [pid, setPid] = useState(0)
  const state = (id: number): Mine => {
    const s: Mine = { ...(q.data?.find((x) => x.project_id === id) ?? { project_id: id, in_at: null, out_at: null }) }
    for (const o of held) if (o.path === `/projects/${id}/check-ins`) { const j = o.json as { way: 'in' | 'out'; at: string }; s[j.way === 'in' ? 'in_at' : 'out_at'] = j.at }
    return s
  }
  // Leaving is more urgent than choosing: a site you are checked in at comes first.
  const inside = projects.find((p) => { const s = state(p.id); return s.in_at && !s.out_at })
  const p = projects.find((x) => x.id === pid) ?? inside ?? projects.find((x) => x.id === Number(localStorage.getItem('sv.site'))) ?? projects[0]
  const m = useMutation({
    mutationFn: async (way: 'in' | 'out') => {
      const at = new Date().toISOString()
      const place = await here()
      const r = await submit({ method: 'POST', path: `/projects/${p.id}/check-ins`, label: `${t(way === 'in' ? 'Check in' : 'Check out')}, ${p.name}`, json: { way, at, ...place } })
      return { ...r, place }
    },
    onSuccess: (r) => { navigator.vibrate?.(30); toast(r.queued ? t('Saved on this phone. It will send when you have signal.') : r.place ? t('Saved') : t('Saved without a location'), r.queued ? 'wait' : 'ok') },
    onError: (e) => toast(e.message, 'bad'),
  })
  if (!p || !q.data) return null
  const s = state(p.id)
  return (
    <Card className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-peach text-ember"><MapPin className="size-6" aria-hidden /></span>
      <span className="min-w-0 flex-1 basis-40">
        {projects.length > 1 ? <select aria-label={t('Project')} className="-ml-1 max-w-full rounded-lg bg-transparent font-semibold" value={p.id} onChange={(e) => setPid(+e.target.value)}>{projects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select> : <b className="block truncate font-semibold">{p.name}</b>}
        <span className="block text-[15px] text-mute">{s.out_at ? t('In {0}, out {1}', time(s.in_at!), time(s.out_at)) : s.in_at ? t('You reached at {0}', time(s.in_at)) : t('Location is taken only at this tap.')}</span>
      </span>
      {!s.out_at && <Button tone={s.in_at ? 'ink' : 'brand'} icon={s.in_at ? LogOut : LogIn} busy={m.isPending} onClick={() => m.mutate(s.in_at ? 'out' : 'in')}>{s.in_at ? t('Check out') : t('Check in')}</Button>}
    </Card>
  )
}
