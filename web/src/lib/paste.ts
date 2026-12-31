export interface PastedItem { section: string; description: string; unit: string; quantity: string; rate: string }

const number = (s: string) => { const n = s.replace(/[₹,\s]|rs\.?/gi, ''); return /^\d+(\.\d+)?$/.test(n) ? n : null }

/**
 * Rows copied from a spreadsheet (tab between cells). A quantity and a rate are the first two numbers after the
 * description, with or without a unit between. A serial number in front, an amount at the end and a heading row are skipped.
 */
export function parseItems(text: string): PastedItem[] {
  const out: PastedItem[] = []
  let section = ''
  for (const line of text.split(/\r?\n/)) {
    const cells = line.split('\t').map((c) => c.trim()).filter(Boolean)
    if (cells.length > 1 && /^(\d+(\.\d+)*|[a-z]|[ivx]+)[.)]?$/i.test(cells[0])) cells.shift()
    if (!cells.length) continue
    const [description, ...rest] = cells
    if (number(description) !== null) continue
    const nums = rest.map(number).filter((n) => n !== null)
    if (!rest.length) { section = description.slice(0, 80); continue }
    if (nums.length < 2 || +nums[0]! <= 0) continue
    out.push({ section, description: description.slice(0, 500), unit: (rest.find((c) => number(c) === null) ?? 'pcs').slice(0, 20), quantity: nums[0]!, rate: String(Math.round(+nums[1]! * 100) / 100) })
  }
  return out
}
