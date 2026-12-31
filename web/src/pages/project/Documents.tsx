import { useMutation, useQuery } from '@tanstack/react-query'
import { Eye, EyeOff, FilePlus2, FileText, Upload } from 'lucide-react'
import { useState } from 'react'
import { FormBody } from '../../forms/forms'
import { get, send } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { day } from '../../lib/format'
import type { ProjectDetail } from '../../lib/types'
import { Button, Card, Choice, Empty, Field, Load, Sheet, Status, useToast } from '../../ui/kit'
import { t } from '../../lib/i18n'

interface Doc { id: number; revision: number; url: string; original_name: string; status: string; shared: boolean; created_at: string; user?: { name: string }; approver?: { name: string } }
interface Series { series: string; title: string; category: string; revisions: Doc[] }
const KINDS = ['architectural', 'structural', 'electrical', 'plumbing', 'contract', 'permit', 'invoice', 'inspection', 'certificate', 'other']
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

export function Documents({ p }: { p: ProjectDetail }) {
  const { can } = useAuth()
  const toast = useToast()
  const [upload, setUpload] = useState<Series | 'new' | null>(null)
  const q = useQuery({ queryKey: ['project', p.id, 'documents'], queryFn: () => get<Series[]>(`/projects/${p.id}/documents`) })
  const m = useMutation({ mutationFn: ([id, body]: [number, object, string]) => send('PATCH', `/projects/${p.id}/documents/${id}`, body), onSuccess: (_, [, , msg]) => toast(t(msg)), onError: (e) => toast(e.message, 'bad') })
  return (
    <div className="grid gap-4">
      {can('docs.manage') && <div className="flex justify-end"><Button icon={FilePlus2} onClick={() => setUpload('new')}>{t('Add document')}</Button></div>}
      <Load q={q}>{(list) => list.length ? <div className="grid items-start gap-4 lg:grid-cols-2">{list.map((s) => {
        const good = s.revisions.find((r) => r.status === 'approved')
        return (
          <Card key={s.series} className="p-5">
            <div className="flex items-start gap-3"><span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-peach text-ember"><FileText className="size-6" aria-hidden /></span><div className="min-w-0 flex-1"><h3 className="font-semibold">{s.title}</h3><p className="text-[15px] text-mute">{t(cap(s.category))}. {good ? t('Build from R{0}', good.revision) : t('No approved revision yet')}</p></div>{can('docs.manage') && <Button small tone="line" icon={Upload} onClick={() => setUpload(s)}>{t('Revise')}</Button>}</div>
            <ul className="mt-4 divide-y divide-line">{s.revisions.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 py-3"><a href={r.url} target="_blank" rel="noreferrer" className="mr-auto min-w-0"><b className="font-semibold underline decoration-line underline-offset-4">R{r.revision}</b> <span className="text-sm text-mute">{day(r.created_at)}, {r.user?.name}</span></a>
                {r.status === 'approved' ? r.id === good?.id ? <Status s="approved" /> : <span className="rounded-full bg-sunk px-3 py-1 text-[13px] text-mute">{t('Replaced')}</span> : can('task.verify') ? <Button small tone="soft" onClick={() => m.mutate([r.id, { approve: true }, t('R{0} approved', r.revision)])}>{t('Approve')}</Button> : <Status s="draft" />}
                {r.id === good?.id && can('portal.manage') && <Button small tone={r.shared ? 'soft' : 'line'} icon={r.shared ? Eye : EyeOff} onClick={() => m.mutate([r.id, { shared: !r.shared }, r.shared ? 'Hidden from the client' : 'Shared with the client'])}>{r.shared ? t('Client sees it') : t('Share')}</Button>}
              </li>))}</ul>
          </Card>)
      })}</div> : <Card><Empty icon={FileText} title={t('No documents yet')}>{t('Keep drawings, contracts and permits here. Old revisions are always kept, never replaced.')}</Empty></Card>}</Load>
      <Sheet open={!!upload} onClose={() => setUpload(null)} title={upload === 'new' ? t('Add document') : t('New revision: {0}', upload?.title ?? '')}>{upload && <UploadForm p={p} series={upload === 'new' ? null : upload} onDone={() => setUpload(null)} />}</Sheet>
    </div>
  )
}

function UploadForm({ p, series, onDone }: { p: ProjectDetail; series: Series | null; onDone: () => void }) {
  const toast = useToast()
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('architectural')
  const m = useMutation({
    mutationFn: () => { const f = new FormData(); f.append('file', file!); if (series) f.append('series', series.series); else { f.append('title', title); f.append('category', category) } return send('POST', `/projects/${p.id}/documents`, f) },
    onSuccess: () => { toast(t('Uploaded. It needs approval before anyone builds from it.')); onDone() }, onError: (e) => toast(e.message, 'bad'),
  })
  return (
    <FormBody onSubmit={() => m.mutate()} busy={m.isPending} label={t('Upload')} disabled={!file || (!series && !title.trim())}>
      <label className="grid min-h-32 cursor-pointer place-content-center justify-items-center gap-2 rounded-card border-2 border-dashed border-[#e3b596] bg-peach/60 p-4 text-center font-medium text-ember focus-within:outline-3 focus-within:outline-brand"><Upload className="size-7" aria-hidden />{file?.name ?? t('Choose a file: PDF, image, Office or DWG')}<input type="file" className="sr-only" accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.xls,.xlsx,.csv,.dwg,.dxf" onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !title) setTitle(f.name.replace(/\.[^.]+$/, '')) }} /></label>
      {!series && <><Field label={t('Title')}><input className="field" required value={title} onChange={(e) => setTitle(e.target.value)} /></Field><Choice label={t('Type')} value={category} onChange={setCategory} items={KINDS.map((k) => ({ id: k, label: cap(k) }))} /></>}
    </FormBody>
  )
}
