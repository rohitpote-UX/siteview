import { Sparkles } from 'lucide-react'
import { t } from '../lib/i18n'
import { hint, type Hint } from '../lib/suggest'

/** What to look at before saying yes. Shown on the row and again beside the Approve button. */
export const Checks = ({ list }: { list?: Hint[] }) => !list?.length ? null : (
  <ul aria-label={t('Check first')} className="grid gap-1.5">{list.map((h) => <li key={h.t} className="flex gap-2 rounded-2xl bg-warnbg px-3 py-2 text-[15px] text-warn"><Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden /><span>{hint(h)}</span></li>)}</ul>
)
