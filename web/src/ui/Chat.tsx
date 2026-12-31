import { useMutation } from '@tanstack/react-query'
import clsx from 'clsx'
import { MessageCircle, SendHorizontal } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { send } from '../lib/api'
import { useAuth } from '../lib/auth'
import { day, time } from '../lib/format'
import { useT } from '../lib/i18n'
import type { Message } from '../lib/types'
import { Button, Empty, useToast } from './kit'

export function Chat({ messages, path }: { messages: Message[]; path: string }) {
  const { user } = useAuth()
  const t = useT()
  const toast = useToast()
  const [body, setBody] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.scrollTo(0, box.current.scrollHeight) }, [messages.length])
  const m = useMutation({ mutationFn: () => send('POST', path, { body }), onSuccess: () => setBody(''), onError: (e) => toast(e.message, 'bad') })
  return (
    <div>
      <div ref={box} className="max-h-[52dvh] overflow-y-auto">
        {messages.length ? <ul className="grid gap-2.5">{messages.map((x) => { const me = x.user_id === user!.id; return <li key={x.id} className={clsx('max-w-[85%] rounded-3xl px-4 py-3', me ? 'justify-self-end rounded-br-lg bg-ink text-white' : 'justify-self-start rounded-bl-lg bg-sunk')}><p>{x.body}</p><p className={clsx('mt-1 text-[13px]', me ? 'text-white/70' : 'text-mute')}>{!me && `${x.user.name}, `}{day(x.created_at)} {time(x.created_at)}</p></li> })}</ul> : <Empty icon={MessageCircle} title={t('No messages yet')}>{t('Questions and answers stay here with the project.')}</Empty>}
      </div>
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (body.trim()) m.mutate() }}><input className="field" aria-label={t('Write a message')} placeholder={t('Write a message')} value={body} onChange={(e) => setBody(e.target.value)} /><Button type="submit" tone="brand" busy={m.isPending} icon={SendHorizontal} aria-label={t('Send')} /></form>
    </div>
  )
}
