import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { CalendarClock, MapPin, MessageCircle, Phone, Plus, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { FormBody } from '../forms/forms'
import { get, send } from '../lib/api'
import { useAuth } from '../lib/auth'
import { day, daysUntil, short, toPaise, today } from '../lib/format'
import { t, useT } from '../lib/i18n'
import type { Lead } from '../lib/types'
import { Button, Card, Choice, Empty, Field, Load, Sheet, Status, Tabs, useToast, VoiceArea } from '../ui/kit'
import { Stat } from '../ui/parts'

const SOURCES: [string, string][] = [['reference', 'Someone told them'], ['site_board', 'Site board'], ['phone', 'Phone call'], ['website', 'Website'], ['social', 'Instagram or Facebook'], ['other', 'Other']]
const STEPS: [string, string][] = [['new', 'New'], ['visited', 'Site visited'], ['quoted', 'Quoted'], ['won', 'Won'], ['lost', 'Lost']]
const over = (l: Lead) => ['won', 'lost'].includes(l.status)
const due = (l: Lead) => !over(l) && !!l.next_on && daysUntil(l.next_on) <= 0
const dial = (p: string) => { const d = p.replace(/\D/g, ''); return d.length === 10 ? `91${d}` : d }

/** Everyone who asked for work, and the day to speak to them next. Most work is lost by not calling back. */
export default function Leads() {
  const t = useT()
  const [tab, setTab] = useState<'due' | 'open' | 'over'>('open')
  const [open, setOpen] = useState<Lead | 'new' | null>(null)
  const q = useQuery({ queryKey: ['leads'], queryFn: () => get<Lead[]>('/leads') })
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2"><h1 className="text-4xl font-semibold tracking-tight">{t('Enquiries')}</h1><Button icon={Plus} onClick={() => setOpen('new')}>{t('Add enquiry')}</Button></div>
      <Load q={q}>{(all) => {
        const live = all.filter((l) => !over(l))
        const list = tab === 'due' ? all.filter(due) : tab === 'open' ? live : all.filter(over)
        const won = all.filter((l) => l.status === 'won').length
        const done = all.filter(over).length
        return <>
          {!!all.length && <Card className="grid grid-cols-3 gap-4 p-6"><Stat label={t('Open')}>{live.length}</Stat><Stat label={t('Possible work')}>{short(live.reduce((n, l) => n + (l.value ?? 0), 0))}</Stat><Stat label={t('Won')} note={done ? t('{0} of {1} finished', won, done) : undefined}>{done ? `${Math.round((won / done) * 100)}%` : '0'}</Stat></Card>}
          <Tabs value={tab} onChange={setTab} className="justify-self-start" items={[{ id: 'due', label: t('Call today'), count: all.filter(due).length }, { id: 'open', label: t('Open'), count: live.length }, { id: 'over', label: t('Won and lost') }]} />
          {list.length ? <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{list.map((l) => (
            <li key={l.id} className="flex flex-col gap-3 rounded-card bg-white p-5 shadow-card">
              <button type="button" onClick={() => setOpen(l)} className="flex-1 text-left"><span className="flex items-start justify-between gap-3"><b className="font-semibold">{l.name}</b><Status s={l.status} /></span>{l.wants && <span className="mt-1 block">{l.wants}</span>}<span className="mt-1 block text-[15px] text-mute">{l.location && <span className="mr-3 inline-flex items-center gap-1"><MapPin className="size-4" aria-hidden />{l.location}</span>}{!!l.value && short(l.value)}</span>{l.next_on && !over(l) && <span className={clsx('mt-2 flex items-center gap-1.5 text-[15px] font-medium', due(l) ? 'text-bad' : 'text-mute')}><CalendarClock className="size-4" aria-hidden />{due(l) && daysUntil(l.next_on) < 0 ? t('Call was due {0}', day(l.next_on)) : t('Call on {0}', day(l.next_on))}</span>}</button>
              {l.phone && <span className="grid grid-cols-2 gap-2"><a href={`tel:${l.phone.replace(/\s/g, '')}`} className="flex h-11 items-center justify-center gap-2 rounded-full bg-peach font-medium text-ember"><Phone className="size-4" aria-hidden />{t('Call')}</a><a href={`https://wa.me/${dial(l.phone)}`} target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center gap-2 rounded-full border border-line font-medium"><MessageCircle className="size-4 text-good" aria-hidden />WhatsApp</a></span>}
            </li>))}</ul> : <Card><Empty icon={UserPlus} title={tab === 'due' ? t('Nobody to call today') : t('No enquiries here')}>{t('Write down everyone who asks for work, with a day to call them back.')}</Empty></Card>}
        </>
      }}</Load>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open === 'new' ? t('Add enquiry') : open?.name ?? ''}>{open && <LeadForm key={open === 'new' ? 0 : open.id} l={open === 'new' ? null : open} onDone={() => setOpen(null)} />}</Sheet>
    </div>
  )
}

function LeadForm({ l, onDone }: { l: Lead | null; onDone: () => void }) {
  const toast = useToast()
  const { user } = useAuth()
  const [f, set] = useState({ name: l?.name ?? '', phone: l?.phone ?? '', location: l?.location ?? '', source: l?.source ?? 'reference', wants: l?.wants ?? '', value: l?.value ? String(l.value / 100) : '', status: l?.status ?? 'new', next_on: l?.next_on?.slice(0, 10) ?? (l ? '' : today(1)), notes: l?.notes ?? '' })
  const [said, setSaid] = useState('')
  const m = useMutation({
    mutationFn: () => send(l ? 'PATCH' : 'POST', `/leads${l ? `/${l.id}` : ''}`, { ...f, phone: f.phone || null, location: f.location || null, wants: f.wants || null, value: f.value ? toPaise(f.value) : null, next_on: f.next_on || null,
      notes: [said.trim() && `${today()}, ${user!.name}: ${said.trim()}`, f.notes].filter(Boolean).join('\n').slice(0, 4000) || null }),
    onSuccess: () => { toast(t('Saved')); onDone() }, onError: (e) => toast(e.message, 'bad'),
  })
  const text = (k: 'name' | 'phone' | 'location' | 'value', extra: object) => <input className="field" value={f[k]} onChange={(e) => set({ ...f, [k]: e.target.value })} {...extra} />
  return (
    <FormBody onSubmit={() => m.mutate()} busy={m.isPending} label={t('Save')} disabled={!f.name.trim()}>
      {l && <Choice label={t('Where does it stand?')} value={f.status} onChange={(status) => set({ ...f, status })} items={STEPS.map(([id, label]) => ({ id, label }))} />}
      {l && <VoiceArea label={t('What was said?')} value={said} onChange={setSaid} rows={2} />}
      {!['won', 'lost'].includes(f.status) && <Field label={t('Call again on')}><input type="date" className="field" value={f.next_on} onChange={(e) => set({ ...f, next_on: e.target.value })} /></Field>}
      <Field label={t('Name')}>{text('name', { required: true, maxLength: 120 })}</Field>
      <Field label={t('Phone')}>{text('phone', { type: 'tel', maxLength: 20 })}</Field>
      <VoiceArea label={t('What do they want?')} value={f.wants} onChange={(wants) => set((o) => ({ ...o, wants: wants.slice(0, 500) }))} rows={2} />
      <Field label={t('Place')}>{text('location', { maxLength: 160 })}</Field>
      <Field label={t('About how much? (₹)')}>{text('value', { type: 'number', inputMode: 'decimal', min: 0 })}</Field>
      <Choice label={t('How did they find you?')} value={f.source} onChange={(source) => set({ ...f, source })} items={SOURCES.map(([id, label]) => ({ id, label }))} />
      {f.notes && <div className="rounded-3xl bg-white p-4"><p className="mb-1 text-sm text-mute">{t('Earlier')}</p><p className="text-[15px] whitespace-pre-line">{f.notes}</p></div>}
    </FormBody>
  )
}
