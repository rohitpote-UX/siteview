import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { get } from '../lib/api'
import { useAuth } from '../lib/auth'
import { inr, qty } from '../lib/format'
import { useT } from '../lib/i18n'
import type { Start } from '../lib/suggest'
import type { Material, Party, Project } from '../lib/types'
import { understand } from '../lib/understand'
import { Chips, FillButton } from '../ui/Chips'
import { VoiceArea } from '../ui/kit'
import { useActions, type Action } from './actions'

/** Say or type one line. We open the right form already filled. */
export function Ask({ onOpen }: { onOpen: (a: Action, start: Start, projectId?: number) => void }) {
  const t = useT()
  const { can } = useAuth()
  const actions = useActions()
  const [text, setText] = useState('')
  const mats = useQuery({ queryKey: ['catalogue'], queryFn: () => get<Material[]>('/materials') })
  const parties = useQuery({ queryKey: ['parties'], queryFn: () => get<Party[]>('/parties'), enabled: can('finance.view', 'expense.submit') })
  const projects = useQuery({ queryKey: ['projects'], queryFn: () => get<Project[]>('/projects') })
  if (!actions.length) return null
  const open = (projects.data ?? []).filter((p) => p.status !== 'completed')
  const got = understand(text, { materials: mats.data ?? [], parties: (parties.data ?? []).filter((p) => p.type !== 'client'), projects: open })
  const act = got && actions.find((a) => a.id === got.action)
  const pick = (a: Action, start: Start, pid?: number) => { onOpen(a, start, pid); setText('') }
  const mat = mats.data?.find((m) => m.id === got?.start.material_id)
  const about = got && [
    mat && `${qty(got.start.quantity!)} ${t(mat.unit)} ${mat.name}`,
    got.start.heads && Object.entries(got.start.heads).map(([k, n]) => `${n} ${t(k)}`).join(', '),
    got.start.amount && inr(got.start.amount),
    got.start.party_id && parties.data?.find((p) => p.id === got.start.party_id)?.name,
    got.projectId && open.find((p) => p.id === got.projectId)?.name,
  ].filter(Boolean).join(', ')
  return (
    <div className="grid gap-3">
      <VoiceArea label={t('Say it or type it')} hint={t('Like "20 bags cement", "5 mason 8 helper" or "paid 5000 for diesel"')} value={text} onChange={setText} rows={1} />
      {text.trim() !== '' && (act
        ? <FillButton title={t(act.label)} note={about || undefined} onClick={() => pick(act.id, got.start, got.projectId)} />
        : text.trim().length > 3 && <Chips label={t('Use these words for')} items={actions.filter((a) => ['report', 'issue'].includes(a.id)).map((a) => ({ key: a.id, text: t(a.label) }))} onPick={(k) => pick(k as Action, { text: text.trim() })} />)}
    </div>
  )
}
