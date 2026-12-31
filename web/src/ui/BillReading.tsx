import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ScanText } from 'lucide-react'
import { useState } from 'react'
import { get, send } from '../lib/api'
import { useAuth } from '../lib/auth'
import { day } from '../lib/format'
import { useT } from '../lib/i18n'
import { Button, Card, Head, Meter, useToast } from './kit'

interface State { ready: boolean; on: boolean; since: string | null; by: string | null; used: number; limit: number }

/** Only the owner sees this. Bills leave the company here, so it says plainly where they go before asking. */
export function BillReadingCard() {
  const t = useT()
  const toast = useToast()
  const qc = useQueryClient()
  const { refresh } = useAuth()
  const [ok, setOk] = useState(false)
  const q = useQuery({ queryKey: ['bill-reading'], queryFn: () => get<State>('/bill-reading') })
  const set = useMutation({ mutationFn: (on: boolean) => send<State>('PUT', '/bill-reading', { on }), onSuccess: (s) => { qc.setQueryData(['bill-reading'], s); setOk(false); refresh().catch(() => {}) }, onError: (e) => toast(e.message, 'bad') })
  const s = q.data
  if (!s) return null
  return (
    <Card className="p-6">
      <Head title={t('Fill bills from a photo')} className="mb-2" action={<ScanText className={s.on ? 'size-6 text-ember' : 'size-6 text-mute'} aria-hidden />} />
      <p>{t('Take a photo of a bill and the form fills itself. The person checks every box before it is saved.')}</p>
      {!s.ready ? <p className="mt-3 rounded-2xl bg-sunk px-4 py-3 text-[15px] text-mute">{t('Not set up on this server yet. It needs a paid AI key. The steps are in the README file.')}</p> : <>
        <ul className="mt-4 grid list-disc gap-2 pl-5 text-[15px] text-mute">
          <li>{t('The photo of the bill is sent to Anthropic, the company that makes the Claude AI. They may keep it for up to 30 days.')}</li>
          <li>{t('Your projects, supplier list and other records are not sent.')}</li>
          <li>{t('Each reading costs money on the AI account of this server. The limit is {0} bills a month.', s.limit)}</li>
        </ul>
        {s.on ? <>
          <div className="mt-5"><p className="mb-2 text-[15px]">{t('{0} of {1} used this month', s.used, s.limit)}</p><Meter value={Math.min(100, (s.used / Math.max(1, s.limit)) * 100)} label={t('{0} of {1} used this month', s.used, s.limit)} /></div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-mute">{s.since && s.by ? t('Switched on by {0}, {1}', s.by, day(s.since)) : ''}</p><Button small tone="line" busy={set.isPending} onClick={() => set.mutate(false)}>{t('Switch off')}</Button></div>
        </> : <>
          <label className="mt-5 flex min-h-12 cursor-pointer items-center gap-3"><input type="checkbox" className="size-6 shrink-0 accent-[#d94800]" checked={ok} onChange={(e) => setOk(e.target.checked)} />{t('I agree to send my company’s bills for reading.')}</label>
          <Button tone="brand" className="mt-3" disabled={!ok} busy={set.isPending} onClick={() => set.mutate(true)}>{t('Switch on')}</Button>
        </>}
      </>}
    </Card>
  )
}
