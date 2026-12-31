import clsx from 'clsx'
import { Copy, Plus, Trash2 } from 'lucide-react'
import type { Catalogue, FeatureInfo } from '../../lib/admin'
import { Button, Card, IconButton, useToast } from '../../ui/kit'

export const Switch = ({ on, onChange, label, disabled }: { on: boolean; onChange: () => void; label: string; disabled?: boolean }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onChange} className={clsx('relative h-8 w-14 shrink-0 rounded-full transition-colors disabled:opacity-50', on ? 'bg-[#d94800]' : 'bg-[#cfc5bb]')}><span className={clsx('absolute top-1 left-1 size-6 rounded-full bg-white shadow transition-transform', on && 'translate-x-6')} /></button>
)

/** Turning one on brings what it needs. Turning one off takes away what cannot work without it. */
export function toggle(all: Record<string, FeatureInfo>, on: string[], key: string): string[] {
  const out = new Set(on)
  const add = (k: string) => { out.add(k); all[k].needs.forEach(add) }
  const drop = (k: string) => { out.delete(k); Object.keys(all).filter((x) => out.has(x) && all[x].needs.includes(k)).forEach(drop) }
  if (out.has(key)) drop(key)
  else add(key)
  return Object.keys(all).filter((k) => out.has(k))
}

export function FeatureSwitches({ cat, on, onChange, notes = {} }: { cat: Catalogue; on: string[]; onChange: (v: string[]) => void; notes?: Record<string, string | false> }) {
  return (
    <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
      {Object.entries(cat.groups).map(([g, title]) => {
        const list = Object.entries(cat.features).filter(([, f]) => f.group === g)
        return (
          <Card key={g} className="p-6">
            <h3 className="mb-1 flex justify-between gap-3 text-lg font-semibold">{title}<span className="text-[15px] font-normal text-mute">{list.filter(([k]) => on.includes(k)).length} of {list.length} on</span></h3>
            <ul className="divide-y divide-line">{list.map(([k, f]) => (
              <li key={k} className="flex items-center justify-between gap-4 py-3">
                <span><b className={clsx('block font-medium', !on.includes(k) && 'text-mute')}>{f.name}</b><span className="block text-[15px] text-mute">{f.about}</span>
                  {!!f.needs.length && <span className="block text-sm text-mute">Works with: {f.needs.map((n) => cat.features[n].name).join(', ')}</span>}{notes[k] && <span className="block text-sm font-medium text-warn">{notes[k]}</span>}</span>
                <Switch on={on.includes(k)} label={f.name} onChange={() => onChange(toggle(cat.features, on, k))} />
              </li>))}</ul>
          </Card>
        )
      })}
    </div>
  )
}

export const stagesOk = (s: [string, number][]) => s.every(([n, w]) => n.trim() && w >= 1) && new Set(s.map(([n]) => n.trim().toLowerCase())).size === s.length && s.reduce((a, [, w]) => a + w, 0) === 100

/** The stages every new project of this company starts with. */
export function StageEditor({ value, onChange }: { value: [string, number][]; onChange: (v: [string, number][]) => void }) {
  const sum = value.reduce((a, [, w]) => a + w, 0)
  const put = (i: number, s: [string, number]) => onChange(value.map((x, j) => (j === i ? s : x)))
  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-[1fr_5.5rem_2.75rem] gap-2 text-sm text-mute"><span>Stage</span><span>% of work</span></div>
      {value.map(([name, w], i) => (
        <div key={i} className="grid grid-cols-[1fr_5.5rem_2.75rem] items-center gap-2">
          <input className="field" aria-label={`Stage ${i + 1}`} maxLength={80} value={name} onChange={(e) => put(i, [e.target.value, w])} />
          <input className="field px-3" aria-label={`Share of stage ${i + 1}`} type="number" min={1} max={100} value={w || ''} onChange={(e) => put(i, [name, Math.round(+e.target.value)])} />
          <IconButton icon={Trash2} label={`Remove ${name || `stage ${i + 1}`}`} className="border-0" disabled={value.length === 1} onClick={() => onChange(value.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div className="flex items-center justify-between gap-3"><Button small tone="line" icon={Plus} disabled={value.length >= 30} onClick={() => onChange([...value, ['', Math.max(1, 100 - sum)]])}>Add a stage</Button><span className={clsx('text-[15px] font-medium', sum === 100 ? 'text-good' : 'text-bad')}>{sum}% {sum !== 100 && 'must be 100%'}</span></div>
    </div>
  )
}

/** A new password is shown once and never again, so the way to pass it on is right here. */
export function OneTime({ title, lines, onDone, done = 'Done' }: { title: string; lines: string[]; onDone: () => void; done?: string }) {
  const toast = useToast()
  const text = lines.join('\n')
  return (
    <div className="grid gap-4">
      <p className="text-lg">{title} The password is shown only once.</p>
      <pre className="rounded-card bg-sunk p-5 font-sans whitespace-pre-wrap">{text}</pre>
      <Button tone="brand" icon={Copy} onClick={() => navigator.clipboard.writeText(text).then(() => toast('Copied'), () => toast('Select the text and copy it', 'bad'))}>Copy message</Button>
      <Button tone="line" onClick={onDone}>{done}</Button>
    </div>
  )
}
export const welcome = (name: string, email: string, password: string, again?: boolean) => [`Namaste ${name},`, again ? 'here is your new Site View password.' : 'your Site View account is ready.', '', `Open: ${location.origin}`, `Email: ${email}`, `Password: ${password}`, '', 'Please change the password in Settings after you sign in.']
