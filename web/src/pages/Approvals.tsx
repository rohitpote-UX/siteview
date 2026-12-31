import { useMutation, useQuery } from '@tanstack/react-query'
import { CheckCheck } from 'lucide-react'
import { useState } from 'react'
import { get, send } from '../lib/api'
import { inr } from '../lib/format'
import { useT } from '../lib/i18n'
import type { Bill, MatRequest } from '../lib/types'
import { BillList } from '../ui/Bills'
import { FillButton } from '../ui/Chips'
import { Button, Card, Empty, Head, Load, Sheet, useToast } from '../ui/kit'
import { RequestList } from './project/Materials'

export default function Approvals() {
  const t = useT()
  const [many, setMany] = useState(false)
  const q = useQuery({ queryKey: ['approvals'], queryFn: () => get<{ bills: Bill[]; materials: MatRequest[] }>('/approvals') })
  return (
    <div className="grid gap-6"><h1 className="pt-2 text-4xl font-semibold tracking-tight">{t('Approvals')}</h1>
      <Load q={q}>{(d) => {
        const clear = d.bills.filter((b) => b.checks && !b.checks.length)
        if (d.bills.length + d.materials.length === 0) return <Card><Empty icon={CheckCheck} title={t('Nothing is waiting for you')}>{t('Bills and material requests from site show up here.')}</Empty></Card>
        return (
          <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
            {!!d.bills.length && <section><Head title={t('Bills')} className="mb-2" />
              {clear.length > 1 && <div className="mb-3"><FillButton title={t('Approve {0} bills together', clear.length)} note={t('{0} in all. Nothing unusual found in these.', inr(clear.reduce((n, b) => n + b.amount, 0)))} onClick={() => setMany(true)} /></div>}
              <BillList bills={d.bills} project /></section>}
            {!!d.materials.length && <section><Head title={t('Materials')} className="mb-2" /><RequestList list={d.materials} project /></section>}
            <Sheet open={many} onClose={() => setMany(false)} title={t('Approve together')}><Together bills={clear} onDone={() => setMany(false)} /></Sheet>
          </div>)
      }}</Load>
    </div>
  )
}

/** Every bill is listed and can be left out. Each one is approved by name, exactly as if opened alone. */
function Together({ bills, onDone }: { bills: Bill[]; onDone: () => void }) {
  const t = useT()
  const toast = useToast()
  const [list] = useState(bills) // What was on screen is what gets approved, even if new bills arrive meanwhile.
  const [out, setOut] = useState<number[]>([])
  const chosen = list.filter((b) => !out.includes(b.id))
  const m = useMutation({
    mutationFn: async () => { const bad: string[] = []; for (const b of chosen) await send('POST', `/projects/${b.project_id}/transactions/${b.id}/decide`, { approve: true }).catch((e: Error) => bad.push(`${b.voucher_no}: ${e.message}`)); return bad },
    onSuccess: (bad) => { toast(bad.length ? bad.join(' ') : t('{0} bills approved', chosen.length), bad.length ? 'bad' : 'ok'); onDone() },
  })
  return (
    <div className="grid gap-5">
      <ul className="divide-y divide-line rounded-card bg-white px-5">{list.map((b) => <li key={b.id}><label className="flex min-h-16 items-center gap-3 py-2"><input type="checkbox" className="size-6 accent-[#d94800]" checked={!out.includes(b.id)} onChange={(e) => setOut(e.target.checked ? out.filter((i) => i !== b.id) : [...out, b.id])} /><span className="min-w-0 flex-1"><b className="block truncate font-medium">{b.party?.name ?? b.description ?? t(b.category)}</b><span className="block truncate text-sm text-mute">{[b.voucher_no, b.project?.name].filter(Boolean).join(', ')}</span></span><b className="font-semibold tabular-nums">{inr(b.amount)}</b></label></li>)}</ul>
      <Button tone="brand" busy={m.isPending} disabled={!chosen.length} onClick={() => m.mutate()}>{t('Approve {0}', inr(chosen.reduce((n, b) => n + b.amount, 0)))}</Button>
    </div>
  )
}
