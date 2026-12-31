import Dexie, { type EntityTable } from 'dexie'

/** Something the user entered that the server may not have yet. */
export interface Outbox {
  id: string // also the Idempotency-Key, so sending twice can never save twice
  userId: number
  method: string
  path: string
  json?: unknown
  form?: [string, string | Blob, string?][]
  label: string
  createdAt: number
  status: 'waiting' | 'failed'
  error?: string
}

export interface Cached {
  key: string // userId|path
  data: unknown
  at: number
}

export const db = new Dexie('siteview') as Dexie & {
  outbox: EntityTable<Outbox, 'id'>
  cache: EntityTable<Cached, 'key'>
}

db.version(1).stores({ outbox: 'id, userId, createdAt', cache: 'key' })
