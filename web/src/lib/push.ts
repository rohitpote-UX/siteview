import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import { get, send } from './api'

export type PushKind = 'approvals' | 'answers' | 'tasks' | 'issues' | 'client' | 'reminders'
interface Settings { key: string | null; kinds: Partial<Record<PushKind, boolean>> }
/** install: an iPhone gives notifications only to apps on the home screen. off/on is about this phone, not the person. */
export type PushState = 'checking' | 'unsupported' | 'install' | 'blocked' | 'off' | 'on'

const iphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

// Never navigator.serviceWorker.ready: it waits for ever where there is no worker, as in development.
const worker = async () => ('serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined)
const current = async () => (await worker())?.pushManager?.getSubscription() ?? null

async function look(): Promise<PushState> {
  if (!('PushManager' in window) || !('Notification' in window)) return iphone() && !installed() ? 'install' : 'unsupported'
  if (!(await worker())) return 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  return Notification.permission === 'granted' && (await current()) ? 'on' : 'off'
}

const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const sameKey = (sub: PushSubscription, key: string) => { const a = sub.options.applicationServerKey, b = bytes(key); return !!a && new Uint8Array(a).every((x, i) => x === b[i]) }

async function register(key: string) {
  const reg = await worker()
  if (!reg) throw new Error()
  let sub = await reg.pushManager.getSubscription()
  if (sub && !sameKey(sub, key)) { await sub.unsubscribe(); sub = null }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) })
  const j = sub.toJSON()
  await send('POST', '/push', { endpoint: j.endpoint, p256dh: j.keys!.p256dh, auth: j.keys!.auth })
}

/** On signing out: this phone stops at once, even with no signal. The server forgets it with the sign-in. */
export const forgetPush = async () => { try { await (await current())?.unsubscribe() } catch { /* nothing more can be done here */ } }

/** The browser may change a phone's address at any time, so tell the server again whenever the app opens. */
export async function refreshPush() {
  try {
    if ((await look()) !== 'on') return
    const { key } = await get<Settings>('/push')
    if (key) await register(key)
  } catch { /* the next start tries again */ }
}

export function usePush() {
  const q = useQuery({ queryKey: ['push'], queryFn: () => get<Settings>('/push') })
  const qc = useQueryClient()
  const [state, setState] = useState<PushState>('checking')
  const check = useCallback(() => look().then(setState), [])
  useEffect(() => { check(); addEventListener('focus', check); return () => removeEventListener('focus', check) }, [check])
  return {
    state, key: q.data?.key, kinds: q.data?.kinds ?? {},
    /** Call from a tap. Browsers refuse the question otherwise. */
    turnOn: async () => {
      if ((await Notification.requestPermission()) === 'granted' && q.data?.key) {
        try { await register(q.data.key) } catch (e) { await forgetPush(); throw e }
      }
      await check()
    },
    turnOff: async () => {
      const sub = await current()
      if (sub) { await sub.unsubscribe(); await send('DELETE', '/push', { endpoint: sub.endpoint }).catch(() => {}) }
      await check()
    },
    choose: async (kind: PushKind, on: boolean) => {
      // The switch moves at once. If the server says no, it moves back.
      const before = q.data
      qc.setQueryData<Settings>(['push'], (o) => o && { ...o, kinds: { ...o.kinds, [kind]: on } })
      try { await send('PATCH', '/push', { kind, on }) } catch (e) { qc.setQueryData(['push'], before); throw e }
    },
    test: async () => { await send('POST', '/push/test', { endpoint: (await current())?.endpoint }) },
  }
}
