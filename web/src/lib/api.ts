import { db, type Outbox } from './db'
import { say } from './i18n'
import type { Me } from './types'

export class ApiError extends Error {
  status: number
  fields: Record<string, string[]>
  constructor(status: number, message: string, fields: Record<string, string[]> = {}) {
    super(say(message))
    this.status = status
    this.fields = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.map(say)]))
  }
}

/** The request never reached the server, or the server could not answer. Safe to try again later. */
export class NetworkError extends Error {
  constructor(message: string) { super(say(message)) }
}

const session = {
  get token() { return localStorage.getItem('sv.token') },
  get user(): Me | null { return JSON.parse(localStorage.getItem('sv.user') ?? 'null') },
}
export const getUser = () => session.user
export function saveSession(token: string | null, user: Me | null) {
  if (token) localStorage.setItem('sv.token', token)
  if (user) localStorage.setItem('sv.user', JSON.stringify(user))
  if (!token && !user) { localStorage.removeItem('sv.token'); localStorage.removeItem('sv.user') }
}

// ---- Connection state, shown in the header ----
type Listener = () => void
const listeners = new Set<Listener>()
let reachable = navigator.onLine
export const connection = {
  get online() { return reachable },
  subscribe(l: Listener) { listeners.add(l); return () => { listeners.delete(l) } },
}
function setReachable(v: boolean) {
  if (v === reachable) return
  reachable = v
  listeners.forEach((l) => l())
}

let onSignedOut: Listener = () => {}
export const whenSignedOut = (l: Listener) => { onSignedOut = l }

async function raw(method: string, path: string, body?: BodyInit, headers: Record<string, string> = {}): Promise<Response> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method, body,
      headers: { Accept: 'application/json', ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}), ...headers },
      signal: AbortSignal.timeout(body instanceof FormData ? 90_000 : 20_000),
    })
  } catch {
    setReachable(false)
    throw new NetworkError('No connection to Site View.')
  }
  // A gateway error means our server did not answer. Treat it like being offline.
  if ([502, 503, 504].includes(res.status)) {
    setReachable(false)
    throw new NetworkError('Site View is not answering right now.')
  }
  setReachable(true)
  if (res.ok) return res

  const err = await res.json().catch(() => ({}))
  if (res.status === 401 && session.token) onSignedOut()
  const first = err.errors ? (Object.values(err.errors)[0] as string[])[0] : null
  throw new ApiError(res.status, first ?? (res.status === 429 ? 'Too many tries. Wait a minute.' : res.status >= 500 ? 'Something went wrong on our side. Try again.' : err.message || 'That did not work.'), err.errors)
}

/** Reads go to the server first. With no signal, the last copy seen by this user is returned. */
export async function get<T>(path: string): Promise<T> {
  const key = `${session.user?.id ?? 0}|${path}`
  try {
    const data = await (await raw('GET', path)).json()
    db.cache.put({ key, data, at: Date.now() }).catch(() => {})
    return data
  } catch (e) {
    if (e instanceof NetworkError) {
      const hit = await db.cache.get(key)
      if (hit) return hit.data as T
    }
    throw e
  }
}

/** Writes that need the server now: approvals, payments, settings. */
export async function send<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const res = body instanceof FormData ? await raw(method, path, body) : await raw(method, path, JSON.stringify(body ?? {}), { 'Content-Type': 'application/json' })
  return res.json()
}

export async function download(path: string, name: string) {
  const blob = await (await raw('GET', path)).blob()
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

// ---- Offline outbox ----
async function deliver(o: Outbox) {
  if (!o.form) return (await raw(o.method, o.path, JSON.stringify(o.json ?? {}), { 'Content-Type': 'application/json', 'Idempotency-Key': o.id })).json()
  const f = new FormData()
  for (const [k, v, name] of o.form) typeof v === 'string' ? f.append(k, v) : f.append(k, v, name ?? 'file')
  return (await raw(o.method, o.path, f, { 'Idempotency-Key': o.id })).json()
}

const retryLater = (e: unknown) => e instanceof NetworkError || (e instanceof ApiError && (e.status >= 500 || [401, 409, 429].includes(e.status)))

/**
 * Field entries. Saved on the phone first, then sent. Returns { queued: true } when there is no signal.
 * A rejected entry (wrong data) is thrown back to the form, which is still open.
 */
export async function submit<T = unknown>(entry: Pick<Outbox, 'method' | 'path' | 'label' | 'json' | 'form'>): Promise<{ queued: boolean; data?: T }> {
  const o: Outbox = { ...entry, id: crypto.randomUUID(), userId: session.user!.id, createdAt: Date.now(), status: 'waiting' }
  await db.outbox.add(o)
  return navigator.locks.request('sv-outbox', async () => {
    try {
      const data = await deliver(o)
      await db.outbox.delete(o.id)
      return { queued: false, data: data as T }
    } catch (e) {
      if (retryLater(e)) return { queued: true }
      await db.outbox.delete(o.id)
      throw e
    }
  })
}

/** Sends waiting entries in the order they were made. Returns how many arrived. */
export async function flush(): Promise<number> {
  const userId = session.user?.id
  if (!userId || !session.token) return 0
  return navigator.locks.request('sv-outbox', { ifAvailable: true }, async (lock) => {
    if (!lock) return 0
    let sent = 0
    for (const o of await db.outbox.where('userId').equals(userId).sortBy('createdAt')) {
      if (o.status === 'failed') continue
      try {
        await deliver(o)
        await db.outbox.delete(o.id)
        sent++
      } catch (e) {
        // One entry the server trips over must not hold up everything behind it.
        if (e instanceof ApiError && e.status >= 500) continue
        if (retryLater(e)) break
        // The server said no. Keep it so the person can see why, instead of losing their work.
        await db.outbox.update(o.id, { status: 'failed', error: (e as Error).message })
      }
    }
    return sent
  })
}

/** Site photos are resized so they upload on a weak signal. Bills are never touched: they must stay readable. */
export async function shrink(file: File, max = 1600): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) })
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.84))
    return out && (out.size < file.size || !/jpe?g|png|webp/.test(file.type)) ? out : file
  } catch {
    return file
  }
}
