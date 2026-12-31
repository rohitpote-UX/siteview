import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { CircleCheck, Circle, PhoneCall } from 'lucide-react'
import { useState } from 'react'
import { admin, type Diary, type NoteKind, type Start } from '../../lib/admin'
import { daysUntil, longDay, time, today } from '../../lib/format'
import { Button, Card, Choice, Field, Head, Load, Sheet, useToast } from '../../ui/kit'

const KIND: Record<NoteKind, string> = { call: 'Call', visit: 'Visit', message: 'Message', note: 'Note' }
const useDiary = (id: number) => useQuery({ queryKey: ['admin', 'diary', id], queryFn: () => admin<Diary>('GET', `/companies/${id}/diary`) })
export const callText = (d: string) => { const n = daysUntil(d); return n === 0 ? 'Call today' : n === 1 ? 'Call tomorrow' : n < 0 ? `Call was due on ${longDay(d)}` : `Next call on ${longDay(d)}` }

/** What we said to each other, and when to call again. Our whole team reads it. The client never does. */
export function DiaryCard({ id }: { id: number }) {
  const q = useDiary(id)
  const [adding, setAdding] = useState(false)
  const [more, setMore] = useState(false)
  return (
    <Card className="p-6">
      <Head title="Diary" action={<Button small icon={PhoneCall} onClick={() => setAdding(true)}>Write down a call</Button>} />
      <Load q={q} rows={1}>{(d) => <>
        <p className={clsx('mt-1', d.next_call_on && d.next_call_on <= today() ? 'font-medium text-warn' : 'text-mute')}>{d.next_call_on ? callText(d.next_call_on) : 'No next call planned.'}</p>
        {d.notes.length > 0 && <ul className="mt-3 divide-y divide-line border-t border-line">{(more ? d.notes : d.notes.slice(0, 4)).map((n) => (
          <li key={n.id} className="py-3"><p className="whitespace-pre-wrap">{n.body}</p><p className="mt-0.5 text-sm text-mute">{[KIND[n.kind], n.admin, `${longDay(n.created_at)} ${time(n.created_at)}`, n.next_on && `next call ${longDay(n.next_on)}`].filter(Boolean).join(', ')}</p></li>))}</ul>}
        {d.notes.length > 4 && <Button small tone="line" className="mt-2" onClick={() => setMore(!more)}>{more ? 'Show less' : `Show all ${d.notes.length}`}</Button>}
      </>}</Load>
      <Sheet open={adding} onClose={() => setAdding(false)} title="Write down a call"><DiaryForm id={id} onDone={() => setAdding(false)} /></Sheet>
    </Card>
  )
}

export function DiaryForm({ id, onDone }: { id: number; onDone: () => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const [ref] = useState(() => crypto.randomUUID())
  const [f, set] = useState({ kind: 'call' as NoteKind, body: '', next_on: '' })
  const m = useMutation({ mutationFn: () => admin<Diary>('POST', `/companies/${id}/diary`, { ref, kind: f.kind, body: f.body, next_on: f.next_on || null }), onSuccess: (d) => { qc.setQueryData(['admin', 'diary', id], d); toast('Written down'); onDone() }, onError: (e) => toast(e.message, 'bad') })
  const soon: [string, number][] = [['Tomorrow', 1], ['In 3 days', 3], ['In a week', 7], ['In a month', 30]]
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); m.mutate() }}>
      <Choice label="What was it?" value={f.kind} onChange={(kind) => set({ ...f, kind })} items={(Object.keys(KIND) as NoteKind[]).map((k) => ({ id: k, label: KIND[k] }))} />
      <Field label="What was said?" hint="Only our team reads this. It cannot be changed later, so do not write passwords here."><textarea className="field h-auto py-3" rows={4} required maxLength={3000} value={f.body} onChange={(e) => set({ ...f, body: e.target.value })} /></Field>
      <div>
        <Field label="Call again on" hint="Leave empty if there is nothing to follow up. This replaces the date that was set before."><input className="field" type="date" min={today()} value={f.next_on} onChange={(e) => set({ ...f, next_on: e.target.value })} /></Field>
        <div className="mt-3 flex flex-wrap gap-2">{soon.map(([label, n]) => <Button key={n} small tone={f.next_on === today(n) ? 'ink' : 'line'} onClick={() => set({ ...f, next_on: f.next_on === today(n) ? '' : today(n) })}>{label}</Button>)}</div>
      </div>
      <Button type="submit" tone="brand" busy={m.isPending} disabled={!f.body.trim()}>Save</Button>
    </form>
  )
}

/** How far a new client has got. Only that it was done and when, never what is in it. */
export function StartCard({ s }: { s: Start }) {
  if (!s.next) return null
  return (
    <Card className="p-6">
      <Head title="Getting started" action={<span className="text-[15px] text-mute">{s.done} of {s.total} done</span>} />
      <ul className="mt-2 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">{s.steps!.map((x) => (
        <li key={x.key} className="flex items-start gap-3">{x.at ? <CircleCheck className="mt-0.5 size-5 shrink-0 text-good" aria-label="Done" /> : <Circle className="mt-0.5 size-5 shrink-0 text-[#cfc5bb]" aria-label="Not yet" />}<span><span className={clsx('block', x.at ? 'text-mute' : 'font-medium')}>{x.name}</span>{x.at && <span className="block text-sm text-mute">{longDay(x.at)}</span>}</span></li>))}</ul>
      <p className="mt-4 text-[15px] text-mute">Next: {s.next}. A short call to help with it is often enough.</p>
    </Card>
  )
}
