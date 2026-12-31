import { useQuery } from '@tanstack/react-query'
import { Download, Plus, ReceiptIndianRupee } from 'lucide-react'
import { useState } from 'react'
import { ActionSheet } from '../../forms/QuickAdd'
import { BillForm } from '../../forms/forms'
import { download, get } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { inr, short } from '../../lib/format'
import type { Bill, Category, Money as M, ProjectDetail } from '../../lib/types'
import { BillList } from '../../ui/Bills'
import { BudgetBlocks, Categories } from '../../ui/Charts'
import { Button, Card, Empty, Head, Load, Sheet, Tabs, useToast } from '../../ui/kit'
import { Stat } from '../../ui/parts'
import { t } from '../../lib/i18n'

export function Money({ p }: { p: ProjectDetail }) {
  const { can } = useAuth()
  const toast = useToast()
  const q = useQuery({ queryKey: ['project', p.id, 'money'], queryFn: () => get<{ totals: M | null; categories: Category[]; transactions: Bill[] }>(`/projects/${p.id}/money`) })
  const [tab, setTab] = useState<'all' | 'expense' | 'income' | 'unpaid'>('all')
  const [adding, setAdding] = useState<null | 'cost' | 'income'>(null)
  return (
    <Load q={q}>
      {({ totals: m, categories, transactions }) => {
        const list = transactions.filter((b) => tab === 'all' || (tab === 'unpaid' ? ['unpaid', 'part_paid', 'overdue'].includes(b.status) : b.type === tab))
        return (
          <div className="grid gap-5 lg:grid-cols-[1fr_1.5fr] lg:items-start">
            <div className="grid gap-5">
              {m && <>
                <Card className="p-6"><Head title={t('Budget')} className="mb-3" /><BudgetBlocks m={m} /></Card>
                <Card className="grid grid-cols-2 gap-5 p-6">
                  <Stat label={t('Paid out')} note={t('Money that has left')}>{short(m.paid)}</Stat><Stat label={t('Still to pay')} note={t('Recorded, not paid')}>{short(m.payable)}</Stat>
                  {m.received !== undefined && <><Stat label={t('Received')} note={t('of {0} billed', short(m.billed!))}>{short(m.received)}</Stat><Stat label={t('Client owes')} note={t('Contract {0}', short(m.contract!))}>{short(m.receivable!)}</Stat></>}
                  <Stat label={t('Waiting for approval')} note={t('Not a cost yet')}>{short(m.pending)}</Stat>
                  {m.margin_so_far !== undefined && <Stat label={t('Billed minus spent')} tone={m.margin_so_far < 0 ? 'text-bad' : 'text-good'} note={t('So far, not final profit')}>{short(m.margin_so_far)}</Stat>}
                </Card>
                {!!categories.length && <Card className="p-6"><Head title={t('Where it went')} className="mb-3" /><Categories rows={categories} /></Card>}
              </>}
              {!m && <Card className="p-6 text-[15px] text-mute">{t('You see the bills you entered. Project totals are for managers and accounts.')}</Card>}
            </div>
            <div className="grid min-w-0 gap-4">
              <div className="flex flex-wrap gap-2">
                {can('expense.submit') && <Button tone="brand" icon={Plus} onClick={() => setAdding('cost')}>{t('Add a bill')}</Button>}
                {can('income.view') && can('finance.record') && <Button icon={Plus} onClick={() => setAdding('income')}>{t('Bill the client')}</Button>}
                {m && <Button tone="line" icon={Download} onClick={() => download(`/projects/${p.id}/export/money`, `${p.name} money.csv`).catch((e) => toast(e.message, 'bad'))}>{t('Excel')}</Button>}
              </div>
              <Tabs value={tab} onChange={setTab} items={[{ id: 'all', label: t('All') }, { id: 'expense', label: t('Costs') }, ...(can('income.view') ? [{ id: 'income' as const, label: t('Client') }] : []), { id: 'unpaid', label: t('Unpaid') }]} />
              {list.length ? <BillList bills={list} /> : <Card><Empty icon={ReceiptIndianRupee} title={t('No entries')}>{t('Add a bill as soon as it arrives. A photo is enough to start.')}</Empty></Card>}
              {tab === 'unpaid' && !!list.length && <p className="text-right text-[15px] text-mute">{t('You owe {0} on these bills, before wages.', inr(list.filter((b) => b.type === 'expense').reduce((s, b) => s + b.due, 0)))}</p>}
            </div>
            <ActionSheet action={adding === 'cost' ? 'bill' : null} projectId={p.id} onClose={() => setAdding(null)} />
            <Sheet open={adding === 'income'} onClose={() => setAdding(null)} title={t('Bill the client')}><BillForm project={p} income onDone={() => setAdding(null)} /></Sheet>
          </div>
        )
      }}
    </Load>
  )
}
