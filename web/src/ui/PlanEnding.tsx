import { CalendarClock, LockKeyhole, MessageCircle, Phone, X } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { daysUntil, longDay } from '../lib/format'
import { useT } from '../lib/i18n'

const KEY = 'sv.plan'

/**
 * For the owner only: the plan ends soon. It can be put away, and comes back at 7 days and at 1 day.
 * After the end, everyone sees that the account is read-only, and the owner also sees how to reach us.
 */
export function PlanEnding() {
  const { user } = useAuth()
  const t = useT()
  const b = user!.business
  const owner = user!.role === 'owner'
  const days = b.ends_on ? daysUntil(b.ends_on) : 99
  const step = [1, 7, 15].find((d) => days <= d)
  const mark = `${b.id} ${b.ends_on} ${step}`
  const [away, setAway] = useState(() => localStorage.getItem(KEY))
  const over = b.state === 'read_only'
  if (!over && (!owner || days < 0 || !step || away === mark)) return null
  const phone = owner ? b.support_phone?.replace(/[^0-9]/g, '').replace(/^0+/, '') : ''
  const Icon = over ? LockKeyhole : CalendarClock
  const pill = 'inline-flex h-11 items-center gap-2 rounded-full bg-white px-4 font-medium text-ink'
  return (
    <div role="status" className="no-print mb-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-3xl bg-warnbg px-5 py-3.5 text-[15px] text-warn">
      <Icon className="size-5 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 basis-60">{over ? t('Your company account is read-only now. You can still see and download everything.') : <><b className="block font-semibold">{days === 0 ? t('Your Site View plan ends today') : days === 1 ? t('Your Site View plan ends tomorrow') : t('Your Site View plan ends in {0} days', days)}, {longDay(b.ends_on!)}</b>{t('Renew before then, so your team can keep adding entries.')}</>}</p>
      {phone && <span className="flex gap-2"><a className={pill} href={`tel:${b.support_phone!.replace(/ /g, '')}`}><Phone className="size-5" aria-hidden />{t('Call us')}</a><a className={pill} target="_blank" rel="noreferrer" href={`https://wa.me/${phone.length === 10 ? `91${phone}` : phone}?text=${encodeURIComponent(t('I want to renew the Site View plan for {0}.', b.name))}`}><MessageCircle className="size-5" aria-hidden />WhatsApp</a></span>}
      {!over && <button type="button" aria-label={t('Close')} onClick={() => { localStorage.setItem(KEY, mark); setAway(mark) }} className="grid size-11 shrink-0 place-items-center rounded-full"><X className="size-5" aria-hidden /></button>}
    </div>
  )
}
