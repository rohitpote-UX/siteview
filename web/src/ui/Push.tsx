import { useMutation } from '@tanstack/react-query'
import { Bell, BellOff, X } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { useT } from '../lib/i18n'
import { usePush, type PushKind } from '../lib/push'
import { Button, Card, Head, useToast } from './kit'

const KINDS: Record<PushKind, string> = {
  approvals: 'Something needs my approval', answers: 'My bill or request is answered', tasks: 'I get a new task',
  issues: 'A serious issue is reported', client: 'News and messages about the home', reminders: 'Daily reminders for work not done yet',
}

/** Settings: notifications on this phone, and what they are about. */
export function PushCard() {
  const t = useT()
  const toast = useToast()
  const p = usePush()
  const act = useMutation({ mutationFn: (f: () => Promise<void>) => f(), onError: (e) => toast(e.message || t('This phone could not switch on notifications. Try again.'), 'bad') })
  if (p.state === 'checking' || p.key === undefined) return null
  const on = p.state === 'on'
  const why = !p.key ? t('Notifications are not set up on this server yet.')
    : p.state === 'install' ? t('On an iPhone, first add Site View to your home screen: tap Share, then Add to Home Screen. Then open it from there.')
    : p.state === 'blocked' ? t('Notifications are blocked for Site View. Allow them in the settings of your browser or phone.')
    : p.state === 'unsupported' ? t('This browser cannot show notifications. Chrome on your phone can.')
    : on ? t('Quiet from 9 at night to 7 in the morning, except for serious issues.') : t('Hear about work that waits for you, even when Site View is closed.')
  return (
    <Card className="p-6">
      <Head title={t('Notifications on this phone')} className="mb-2" action={on ? <Bell className="size-6 text-ember" aria-hidden /> : <BellOff className="size-6 text-mute" aria-hidden />} />
      <p className="text-mute">{why}</p>
      {p.key && p.state === 'off' && <Button tone="brand" icon={Bell} className="mt-4" busy={act.isPending} onClick={() => act.mutate(p.turnOn)}>{t('Turn on notifications')}</Button>}
      {p.key && on && <>
        <fieldset className="mt-4 divide-y divide-line" disabled={act.isPending}>
          <legend className="sr-only">{t('Tell me when')}</legend>
          {(Object.keys(p.kinds) as PushKind[]).map((k) => (
            <label key={k} className="flex min-h-13 cursor-pointer items-center justify-between gap-4 py-2"><span>{t(KINDS[k])}</span><input type="checkbox" className="size-6 shrink-0 accent-[#d94800]" checked={p.kinds[k]} onChange={(e) => { const v = e.target.checked; act.mutate(() => p.choose(k, v)) }} /></label>
          ))}
        </fieldset>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button small tone="line" busy={act.isPending} onClick={() => act.mutate(p.test, { onSuccess: () => toast(t('Sent. It should appear in a few seconds.')) })}>{t('Send a test')}</Button>
          <Button small tone="line" onClick={() => act.mutate(p.turnOff)}>{t('Turn off')}</Button>
        </div>
      </>}
    </Card>
  )
}

/** Home screen: offered once. After "Not now" it lives only in Settings. */
export function PushNudge() {
  const t = useT()
  const toast = useToast()
  const { user } = useAuth()
  const p = usePush()
  const flag = `sv.push.${user!.id}`
  const [no, setNo] = useState(() => !!localStorage.getItem(flag))
  const on = useMutation({ mutationFn: p.turnOn, onSuccess: hide, onError: (e) => toast(e.message || t('This phone could not switch on notifications. Try again.'), 'bad') })
  function hide() { localStorage.setItem(flag, '1'); setNo(true) }
  if (no || !p.key || p.state !== 'off') return null
  return (
    <section aria-label={t('Notifications on this phone')} className="flex items-center gap-3 rounded-card bg-peach p-4">
      <Bell className="size-6 shrink-0 text-ember" aria-hidden />
      <p className="min-w-0 flex-1 text-[15px]">{t('Hear about work that waits for you, even when Site View is closed.')}</p>
      <Button small tone="brand" busy={on.isPending} onClick={() => on.mutate()}>{t('Turn on')}</Button>
      <button type="button" aria-label={t('Not now')} onClick={hide} className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-mute"><X className="size-4" aria-hidden /></button>
    </section>
  )
}
