import { useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { useLiveQuery } from 'dexie-react-hooks'
import { CloudCheck, CloudOff, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { connection, flush, getUser } from '../lib/api'
import { db } from '../lib/db'
import { time, day } from '../lib/format'
import { useT } from '../lib/i18n'
import { Button, Empty, Sheet, useToast } from './kit'

export const useOnline = () => useSyncExternalStore(connection.subscribe, () => connection.online)

/** Keeps the outbox moving, and always tells the person which entries have not arrived yet. */
export function SyncChip() {
  const t = useT()
  const online = useOnline()
  const qc = useQueryClient()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const uid = getUser()?.id ?? 0
  const items = useLiveQuery(() => db.outbox.where('userId').equals(uid).sortBy('createdAt'), [uid]) ?? []
  const failed = items.filter((i) => i.status === 'failed').length

  const run = useCallback(async () => {
    setBusy(true)
    const n = await flush().finally(() => setBusy(false))
    if (n) { toast(`${n} ${t('Sent').toLowerCase()}`); qc.invalidateQueries() }
    else if (!connection.online) qc.invalidateQueries() // nothing waiting: ask for fresh data, which also finds out if signal is back
  }, [qc, toast, t])

  useEffect(() => {
    run()
    const wake = () => { if (document.visibilityState === 'visible') run() }
    addEventListener('online', run)
    document.addEventListener('visibilitychange', wake)
    // navigator.onLine is often wrong on site Wi-Fi, so also just try while something is waiting.
    const timer = setInterval(async () => { if (!connection.online || await db.outbox.where('userId').equals(uid).filter((o) => o.status === 'waiting').count()) run() }, 20_000)
    return () => { removeEventListener('online', run); document.removeEventListener('visibilitychange', wake); clearInterval(timer) }
  }, [run, uid])

  if (online && !items.length) return null
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={clsx('flex h-11 items-center gap-2 rounded-full px-4 text-sm font-medium', failed ? 'bg-badbg text-bad' : 'bg-warnbg text-warn')}>
        {online ? <RefreshCw className={clsx('size-4', busy && 'animate-spin')} aria-hidden /> : <CloudOff className="size-4" aria-hidden />}
        {items.length ? `${items.length} ${t('waiting')}` : t('No signal')}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('Waiting to send')} footer={items.length ? <Button className="w-full" busy={busy} onClick={run}>{t('Send now')}</Button> : undefined}>
        {!items.length && <Empty icon={online ? CloudCheck : CloudOff} title={online ? t('All sent') : t('No signal')}>{!online && t('You can keep working. New entries are saved on this phone.')}</Empty>}
        <ul className="grid gap-3">
          {items.map((o) => (
            <li key={o.id} className="rounded-2xl bg-white p-4">
              <p className="font-medium">{o.label}</p>
              <p className="text-sm text-mute">{day(new Date(o.createdAt).toISOString())}, {time(new Date(o.createdAt).toISOString())}</p>
              {o.status === 'failed' && (
                <>
                  <p className="mt-2 rounded-xl bg-badbg px-3 py-2 text-sm text-bad">{o.error}</p>
                  <div className="mt-3 flex gap-2">
                    <Button small tone="line" onClick={async () => { await db.outbox.update(o.id, { status: 'waiting', error: undefined }); run() }}>{t('Try again')}</Button>
                    <Button small tone="bad" onClick={() => { if (confirm(t('Delete "{0}" from this phone? It was never sent.', o.label))) db.outbox.delete(o.id) }}>{t('Delete')}</Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  )
}
