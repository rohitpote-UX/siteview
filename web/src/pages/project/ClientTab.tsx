import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { Check, MessageSquareQuote, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FormBody } from '../../forms/forms'
import { get, send } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { day, inr, toPaise, today } from '../../lib/format'
import type { Decision, Message, ProjectDetail, Update } from '../../lib/types'
import { Chat } from '../../ui/Chat'
import { Button, Card, Choice, Empty, Field, Head, IconButton, Load, Sheet, Status, useToast, VoiceArea } from '../../ui/kit'
import { rich, t } from '../../lib/i18n'
import { addLine } from '../../forms/forms'
import { useSuggest } from '../../lib/suggest'
import { FillButton } from '../../ui/Chips'

interface Desk { progress: number; published_progress: number; published_at: string | null; clients: { id: number; name: string; phone: string | null; email: string }[]; updates: Update[]; decisions: Decision[]; messages: Message[] }

/** The team decides what the homeowner sees. Nothing reaches the client until it is published here. */
export function ClientTab({ p }: { p: ProjectDetail }) {
  const { can } = useAuth()
  const toast = useToast()
  const [body, setBody] = useState('')
  const [picked, setPicked] = useState<number[]>([])
  const [sheet, setSheet] = useState<'ask' | Decision | null>(null)
  const base = `/projects/${p.id}/client`
  const q = useQuery({ queryKey: ['project', p.id, 'client'], queryFn: () => get<Desk>(base) })
  const draft = useSuggest(p.id)?.update ?? []
  const publish = useMutation({ mutationFn: () => send('POST', `${base}/publish`, { body, photo_ids: picked }), onSuccess: () => { toast(t('Published to the client')); setBody(''); setPicked([]) }, onError: (e) => toast(e.message, 'bad') })
  return (
    <Load q={q}>
      {(d) => (
        <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
          <div className="grid gap-5">
            {!d.clients.length && <Card className="flex flex-wrap items-center justify-between gap-3 bg-warnbg! p-5 text-warn"><span>{t('No client can sign in to this project yet.')}</span>{can('team.manage') && <Link to="/team" className="flex h-11 items-center font-medium underline underline-offset-4">{t('Add their login')}</Link>}</Card>}
            <Card className="p-6">
              <Head title={t('Tell the client what happened')} />
              <p className="mb-4 text-[15px] text-mute">{d.published_at
                ? rich('They see {0}, published {1}. The site is at {2}. Publishing shows them the new number and every stage.', <b className="text-ink">{d.published_progress}%</b>, day(d.published_at), <b className="text-ink">{d.progress}%</b>)
                : rich('They see {0}. The site is at {1}. Publishing shows them the new number and every stage.', <b className="text-ink">{d.published_progress}%</b>, <b className="text-ink">{d.progress}%</b>)}</p>
              <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); publish.mutate() }}>
                {!body.trim() && draft.length > 0 && <FillButton title={t('Write it from the daily reports')} note={t('Finished work only. Read it before you publish.')} onClick={() => setBody(draft.slice(-8).reduce(addLine, ''))} />}
                <VoiceArea label={t('In simple words')} value={body} onChange={setBody} />
                {!!p.photos.length && <fieldset><legend className="mb-2 text-[15px] font-medium">{t('Photos to share')}</legend><div className="no-bar flex gap-2 overflow-x-auto p-1">{p.photos.map((x) => { const on = x.shared || picked.includes(x.id); return <button key={x.id} type="button" aria-pressed={on} disabled={x.shared} aria-label={x.caption ?? t('Site photo')} onClick={() => setPicked(on ? picked.filter((i) => i !== x.id) : [...picked, x.id])} className={clsx('relative size-22 shrink-0 overflow-hidden rounded-2xl', on && 'ring-3 ring-[#d94800]')}><img src={x.url} alt="" className="size-full object-cover" />{on && <span className="absolute right-1 bottom-1 grid size-6 place-items-center rounded-full bg-[#d94800] text-white"><Check className="size-4" /></span>}</button> })}</div></fieldset>}
                <Button type="submit" tone="brand" busy={publish.isPending} disabled={!body.trim()}>{t('Publish update')}</Button>
              </form>
            </Card>
            {!!d.updates.length && <Card className="p-6"><Head title={t('Published so far')} className="mb-2" /><ul className="divide-y divide-line">{d.updates.map((u) => <li key={u.id} className="flex gap-4 py-3"><b className="w-12 shrink-0 text-lg font-semibold tabular-nums">{u.progress}%</b><span><span className="block">{u.body}</span><span className="text-sm text-mute">{day(u.created_at)}, {u.user?.name}</span></span></li>)}</ul></Card>}
          </div>
          <div className="grid gap-5">
            <Card className="p-6"><Head title={t('Decisions and changes')} className="mb-3" action={<Button small icon={Plus} onClick={() => setSheet('ask')}>{t('Ask client')}</Button>} />
              {d.decisions.length ? <ul className="grid gap-3">{d.decisions.map((x) => <li key={x.id} className="rounded-3xl bg-sunk p-4"><p className="text-sm text-mute">{x.kind === 'change' ? t('Client asked') : t('You asked')}, {day(x.created_at)}</p><p className="font-semibold">{x.title}</p>{x.details && <p className="text-[15px]">{x.details}</p>}{x.options && x.status === 'pending' && <p className="text-[15px] text-mute">{x.options.map((o) => o.name).join(', ')}</p>}{x.chosen && <p className="font-medium">{t('They chose: {0}', x.chosen)}</p>}{x.cost_impact !== 0 && <p className="text-[15px] text-mute">{t(x.cost_impact > 0 ? 'Adds {0}' : 'Saves {0}', inr(Math.abs(x.cost_impact)))}</p>}<div className="mt-3 flex items-center justify-between gap-2">{x.status === 'pending' ? <span className="text-[15px] font-medium text-warn">{x.kind === 'change' ? t('Waiting for your answer') : t('Waiting for the client')}</span> : <Status s={x.status} />}{x.kind === 'change' && x.status === 'pending' && <Button small tone="soft" onClick={() => setSheet(x)}>{t('Answer')}</Button>}</div></li>)}</ul> : <Empty icon={MessageSquareQuote} title={t('Nothing to decide')}>{t('Ask about tiles, colours or extra work here, so the answer is on record.')}</Empty>}
            </Card>
            <Card className="p-6"><Head title={t('Messages')} className="mb-3" /><Chat messages={d.messages} path={`${base}/messages`} /></Card>
          </div>
          <Sheet open={!!sheet} onClose={() => setSheet(null)} title={sheet === 'ask' ? t('Ask the client') : t('Answer the request')}>{sheet && <DecisionForm base={base} d={sheet === 'ask' ? null : sheet} onDone={() => setSheet(null)} />}</Sheet>
        </div>
      )}
    </Load>
  )
}

function DecisionForm({ base, d, onDone }: { base: string; d: Decision | null; onDone: () => void }) {
  const toast = useToast()
  const { has } = useAuth()
  const [f, set] = useState({ title: '', details: '', cost: '', due_date: today(7), approve: 'yes', response: '' })
  const [options, setOptions] = useState<{ name: string; cost: string }[]>([])
  const filled = options.filter((o) => o.name.trim())
  const m = useMutation({
    mutationFn: () => d ? send('POST', `${base}/decisions/${d.id}`, { approve: f.approve === 'yes', response: f.response || null, cost_impact: toPaise(f.cost || 0) }) : send('POST', `${base}/decisions`, { title: f.title, details: f.details || null, cost_impact: filled.length ? 0 : toPaise(f.cost || 0), due_date: f.due_date || null, ...(filled.length ? { options: filled.map((o) => ({ name: o.name.trim(), cost_impact: toPaise(o.cost || 0) })) } : {}) }),
    onSuccess: () => { toast(t('Sent to the client')); onDone() }, onError: (e) => toast(e.message, 'bad'),
  })
  const cost = <Field label={t('Change in cost (₹)')} hint={t('Use a minus sign if it saves money. Leave empty if nothing changes.')}><input className="field" type="number" value={f.cost} onChange={(e) => set({ ...f, cost: e.target.value })} /></Field>
  return (
    <FormBody onSubmit={() => m.mutate()} busy={m.isPending} label={t('Send')} disabled={!d && (!f.title.trim() || filled.length === 1 || new Set(filled.map((o) => o.name.trim())).size !== filled.length)}>
      {d ? <><p className="rounded-3xl bg-white p-4"><b className="block font-semibold">{d.title}</b>{d.details}</p><Choice label={t('Your answer')} value={f.approve} onChange={(v) => set({ ...f, approve: v })} items={[{ id: 'yes', label: t('Yes, we will do it') }, { id: 'no', label: t('Not possible') }]} />{f.approve === 'yes' && cost}<Field label={t('Explain')}><textarea className="field h-auto py-3" rows={3} value={f.response} onChange={(e) => set({ ...f, response: e.target.value })} /></Field></>
        : <><Field label={t('What should they decide?')}><input className="field" required placeholder={t('Choose the bathroom tiles')} value={f.title} onChange={(e) => set({ ...f, title: e.target.value })} /></Field><Field label={t('Explain the choice')}><textarea className="field h-auto py-3" rows={3} value={f.details} onChange={(e) => set({ ...f, details: e.target.value })} /></Field>
          {has('selections') && <fieldset className="grid gap-2"><legend className="mb-2 text-[15px] font-medium">{t('Choices for the client')}</legend>
            {options.map((o, i) => <div key={i} className="grid grid-cols-[1fr_8rem_2.75rem] gap-2"><input className="field" aria-label={t('Choice {0}', i + 1)} placeholder={t('Choice {0}', i + 1)} maxLength={120} value={o.name} onChange={(e) => setOptions(options.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /><input className="field px-3" type="number" aria-label={t('Change in cost (₹)')} placeholder="₹ 0" value={o.cost} onChange={(e) => setOptions(options.map((x, j) => (j === i ? { ...x, cost: e.target.value } : x)))} /><IconButton icon={Trash2} label={t('Remove choice {0}', i + 1)} className="border-0" onClick={() => setOptions(options.filter((_, j) => j !== i))} /></div>)}
            {options.length > 0 && <p className="text-sm text-mute">{t('The amount is what each choice adds to the cost. Give at least two.')}</p>}
            {options.length < 6 && <Button small tone="line" icon={Plus} className="justify-self-start" onClick={() => setOptions([...options, { name: '', cost: '' }, ...(options.length ? [] : [{ name: '', cost: '' }])])}>{options.length ? t('One more choice') : t('Offer choices with prices')}</Button>}</fieldset>}
          {!options.length && cost}<Field label={t('Answer needed by')}><input type="date" className="field" min={today()} value={f.due_date} onChange={(e) => set({ ...f, due_date: e.target.value })} /></Field></>}
    </FormBody>
  )
}
