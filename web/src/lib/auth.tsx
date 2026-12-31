import { useQueryClient } from '@tanstack/react-query'
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { flush, get, getUser, saveSession, send, whenSignedOut } from './api'
import { db } from './db'
import { setLang } from './i18n'
import { forgetPush, refreshPush } from './push'
import type { Feature, Me } from './types'

interface Auth { user: Me | null; signIn: (path: '/login' | '/register', body: object) => Promise<Me>; signOut: () => Promise<void>; refresh: () => Promise<void>; can: (...abilities: string[]) => boolean; has: (...features: Feature[]) => boolean }
/** On for every company until someone changes it. Used only for a session saved before features existed. */
const CORE: Feature[] = ['tasks', 'reports', 'labour', 'issues', 'documents', 'money', 'materials', 'portal', 'assistant', 'notifications', 'bill_reading']
const Ctx = createContext<Auth>(null!)
export const useAuth = () => use(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(getUser)
  const qc = useQueryClient()

  const forget = useCallback(async () => {
    saveSession(null, null)
    setUser(null)
    qc.clear()
    await forgetPush()
    // Shared phones are common on site. Leave no company data behind. Unsent entries stay, tied to their owner.
    await db.cache.clear()
    if ('caches' in window) await caches.delete('photos')
  }, [qc])

  const refresh = useCallback(async () => {
    const me = await get<Me>('/me')
    saveSession(null, me)
    setUser(me)
  }, [])

  useEffect(() => { whenSignedOut(() => { forget() }) }, [forget])
  useEffect(() => { if (getUser()) refresh().then(refreshPush).catch(() => {}) }, [refresh])

  const value = useMemo<Auth>(() => ({
    user, refresh,
    can: (...a) => a.some((x) => user?.abilities.includes(x)),
    has: (...f) => f.some((x) => (user?.features ?? CORE).includes(x)),
    signIn: async (path, body) => {
      const r = await send<{ token: string; user: Me }>('POST', path, body)
      saveSession(r.token, r.user)
      setLang(r.user.language)
      setUser(r.user)
      flush()
      return r.user
    },
    signOut: async () => { await send('POST', '/logout').catch(() => {}); await forget() },
  }), [user, refresh, forget])

  return <Ctx value={value}>{children}</Ctx>
}
