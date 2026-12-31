import type { Start } from './suggest'

/**
 * Turns "20 bags cement" or "paid 5000 to Balaji cash" into a filled form, in English, Marathi or Hindi.
 * Plain word matching on the phone: works with no signal, costs nothing, and sends nothing anywhere.
 * It only ever opens a form. When unsure it says nothing rather than guess.
 */
export type Act = 'report' | 'attendance' | 'material' | 'issue' | 'bill'
export interface Understood { action: Act; start: Start; projectId?: number }
interface Named { id: number; name: string }

const has = (s: string, words: string[]) => words.some((w) => new RegExp(`(^|[^\\p{L}\\p{M}])${w}([^\\p{L}\\p{M}]|$)`, 'u').test(s))

const SKILLS: Record<string, string[]> = {
  Mason: ['masons?', 'mistri', 'mistry', 'gavandi', 'गवंडी', 'मिस्त्री', 'राजमिस्त्री'],
  Helper: ['helpers?', 'labou?rs?', 'majdoor', 'mazdoor', 'majur', 'हेल्पर', 'मजूर', 'मजदूर', 'मज़दूर', 'बिगारी'],
  Carpenter: ['carpenters?', 'sutar', 'सुतार', 'बढ़ई', 'कारपेंटर'],
  'Bar bender': ['bar ?benders?', 'fitters?', 'फिटर', 'बार ?बेंडर'],
  Electrician: ['electricians?', 'wiremen', 'wireman', 'इलेक्ट्रिशियन', 'वायरमन'],
  Plumber: ['plumbers?', 'प्लंबर'],
  Painter: ['painters?', 'पेंटर', 'रंगारी'],
}
/** Local words for a material, matched against the company's own material names. */
const STUFF: [string, string[]][] = [
  ['cement', ['सिमेंट', 'सीमेंट', 'siment']], ['steel', ['स्टील', 'सळई', 'सळी', 'सरिया', 'saria', 'sariya', 'tmt']], ['sand', ['वाळू', 'रेत', 'बालू', 'valu', 'reti', 'रेती']],
  ['brick', ['bricks', 'विटा', 'वीट', 'ईंट', 'ईंटें', 'vita', 'eent']], ['aggregate', ['खडी', 'गिट्टी', 'khadi', 'gitti', 'metal']], ['tile', ['tiles', 'टाइल', 'टाइल्स', 'लाद्या', 'फरशी']],
  ['paint', ['रंग', 'पेंट']], ['conduit', ['कंड्युट', 'पाईप', 'पाइप', 'pipe', 'pipes']],
]
const MONEY = ['₹', 'rs\\.?', 'rupees?', 'रु\\.?', 'रुपये', 'रुपए', 'paid', 'pay', 'bill', 'expense', 'kharch', 'kharcha', 'dile', 'diya', 'diye', 'दिले', 'दिला', 'दिया', 'दिए', 'बिल', 'खर्च', 'भाडे', 'किराया', 'rent', 'advance']
const PAID = ['paid', 'dile', 'diya', 'diye', 'दिले', 'दिला', 'दिया', 'दिए']
const COST: [string, string[]][] = [
  ['Fuel', ['diesel', 'petrol', 'fuel', 'डिझेल', 'डीजल', 'डीज़ल', 'पेट्रोल']], ['Transport', ['transport', 'tempo', 'truck', 'lorry', 'टेम्पो', 'ट्रक', 'वाहतूक', 'भाड़ा']],
  ['Machinery', ['jcb', 'mixer', 'crane', 'vibrator', 'जेसीबी', 'मिक्सर']], ['Electricity and water', ['electricity', 'light bill', 'water', 'tanker', 'वीज', 'बिजली', 'पाणी', 'पानी', 'टँकर', 'टैंकर']],
  ['Permits', ['permit', 'municipal', 'परवाना']],
]
const TROUBLE = ['leak\\w*', 'cracks?', 'cracked', 'broken', 'problem', 'issue', 'damaged?', 'unsafe', 'stopped', 'गळती', 'तडा', 'तडे', 'अडचण', 'तुटले', 'तुटली', 'बंद', 'समस्या', 'दरार', 'टूटा', 'टूटी', 'रिसाव', 'लीक\\S*']
const TIMES: [string, number][] = [['(?:crores?|cr|कोटी|करोड़)', 1e7], ['(?:lakhs?|lacs?|लाख)', 1e5], ['(?:k|thousand|hajar|hazaar|hazar|हजार|हज़ार)', 1e3], ['', 1]]
const UNIT = '(?:bags?|gon[iy]|pcs|pieces|nos?|boxe?s?|brass|kgs?|kilos?|tons?|tonnes?|litres?|liters?|ltrs?|पोती|गोणी|गोण्या|बोरी|बोरियाँ|बैग|नग|बॉक्स|ब्रास|किलो|टन|लिटर|लीटर)'

const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)
const STOP = new Set(['site', 'works', 'work', 'traders', 'agency', 'suppliers', 'supplier', 'family', 'house', 'the', 'and', 'phase', 'project', 'tower', 'bill', 'cement', 'steel', 'sand', 'tiles', 'plumbing', 'electricals'])

/** The one with the most distinctive words in the text. A tie means we do not know. */
function named<T extends Named>(text: string, list: T[], skip = STOP): T | undefined {
  const said = new Set(words(text))
  const scored = list.map((x) => ({ x, n: words(x.name).filter((w) => w.length > 2 && !skip.has(w) && !/^\d/.test(w) && said.has(w)).length })).filter((s) => s.n).sort((a, b) => b.n - a.n)
  return scored.length && scored[0].n !== scored[1]?.n ? scored[0].x : undefined
}

function rupees(s: string): number | undefined {
  const found: number[] = []
  let rest = s.replace(/(\d),(?=\d)/g, '$1')
  for (const [unit, by] of TIMES) rest = rest.replace(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${unit}(?![\\p{L}\\p{M}\\d])`, 'gu'), (_, n) => { found.push(+n * by); return ' ' })
  return found.length ? Math.max(...found) : undefined
}

export function understand(input: string, known: { materials: Named[]; parties: Named[]; projects: Named[] }): Understood | null {
  const s = input.toLowerCase().replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).trim()
  if (!s) return null
  const projectId = named(s, known.projects)?.id
  const as = (action: Act, start: Start): Understood => ({ action, start, projectId })

  if (has(s, MONEY) || /₹/.test(s)) {
    const amount = rupees(s.replace(new RegExp(`\\d+(?:\\.\\d+)?\\s*${UNIT}(?![\\p{L}\\p{M}])`, 'gu'), ' '))
    if (amount) {
      const party = named(s, known.parties, new Set(['the', 'and']))
      const category = COST.find(([, w]) => has(s, w))?.[0]
      const by = has(s, ['cash', 'रोख', 'नकद', 'कॅश', 'कैश']) ? 'cash' : has(s, ['cheque', 'check', 'चेक']) ? 'cheque' : has(s, ['bank', 'neft', 'rtgs', 'बँक', 'बैंक']) ? 'bank' : 'upi'
      return as('bill', { amount: Math.round(amount * 100), party_id: party?.id, category, description: input.trim().slice(0, 200), paid: has(s, PAID) ? by : undefined })
    }
  }

  const heads: Record<string, number> = {}
  for (const [skill, w] of Object.entries(SKILLS)) {
    const any = `(?:${w.join('|')})(?![\\p{L}\\p{M}])`
    const n = new RegExp(`(\\d{1,3})\\s*${any}`, 'u').exec(s) ?? new RegExp(`${any}\\s*[:=-]?\\s*(\\d{1,3})(?!\\d)(?!\\s*(?:${Object.values(SKILLS).flat().join('|')}))`, 'u').exec(s)
    if (n && +n[1] > 0) heads[skill] = Math.min(500, +n[1])
  }
  if (Object.keys(heads).length) return as('attendance', { heads })

  let q = s
  for (const [en, local] of STUFF) if (has(s, [en, ...local])) q += ` ${en} ${en}s`
  const material = named(q, known.materials, new Set(['the', 'and']))
  if (material) {
    // "OPC 53" and "2x2" are part of the name, not the amount.
    const own = new Set(material.name.match(/\d+/g))
    const count = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${UNIT}(?![\\p{L}\\p{M}])`, 'u').exec(s)?.[1] ?? s.replace(/\d+x\d+|\d+\s*mm/g, ' ').match(/\d+(?:\.\d+)?/g)?.find((n) => !own.has(n))
    if (count && +count > 0 && !has(s, TROUBLE)) return as('material', { material_id: material.id, quantity: +count })
  }
  if (has(s, TROUBLE)) return as('issue', { text: input.trim() })
  return null
}
