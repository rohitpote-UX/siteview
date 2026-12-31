// Draws the app icons and the demo site pictures. Run: node scripts/make-images.mts
import { mkdirSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { building } from '../src/lib/building.ts'

const icon = (pad: number, radius: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${radius}" fill="#F4590B"/>
<g transform="translate(256 256) scale(${pad}) translate(-256 -256)"><path d="M256 92 412 182 256 272 100 182Z" fill="#fff"/><path d="M100 232 256 322 412 232V276L256 366 100 276Z" fill="#fff" opacity=".78"/>
<path d="M100 326 256 416 412 326" fill="none" stroke="#fff" stroke-width="20" stroke-dasharray="30 22" stroke-linejoin="round"/></g></svg>`
mkdirSync('public', { recursive: true })
writeFileSync('public/icon.svg', icon(1, 120))
for (const s of [180, 192, 512]) await sharp(Buffer.from(icon(1, s === 180 ? 0 : 120))).resize(s).png().toFile(`public/icon-${s}.png`)
await sharp(Buffer.from(icon(0.74, 0))).resize(512).png().toFile('public/icon-maskable.png')

const fill: any = {
  done: { left: '#CFC6BC', right: '#A3978B', top: '#E8E1DA', slabL: '#ECE6E0', slabR: '#BDB1A5', glassL: '#453B34', glassR: '#2E2722' },
  now: { left: '#D8CDC2', right: '#AFA195', top: '#EDE5DD', slabL: '#E58A3C', slabR: '#BF661E', glassL: '#6B5B4F', glassR: '#4B3F37' },
}
function scene(floors: number, progress: number, sky: [string, string], sun: number) {
  const b = building(floors, progress)
  const [x, y, w, h] = b.viewBox
  const c = b.crane
  const k = Math.min(760 / w, 640 / h)
  const f = b.floors.filter((f) => f.state !== 'next').map((f) => f.shapes.map((s) => `<polygon points="${s.points}" fill="${fill[f.state][s.kind]}"/>`).join('') + f.poles.map(([p, q]) => `<path d="M${p}L${q}" stroke="#D98A1F" stroke-width="1.5"/>`).join('')).join('')
  const hills = `<path d="M0 640Q180 520 380 600T760 560T1200 610V900H0Z" fill="#8FA08A" opacity=".55"/><path d="M0 690Q300 610 620 670T1200 650V900H0Z" fill="#7C8B6C" opacity=".6"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900"><defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient><linearGradient id="g" x2="0" y2="1"><stop stop-color="#C9A27C"/><stop offset="1" stop-color="#A67C56"/></linearGradient></defs>
<rect width="1200" height="900" fill="url(#s)"/><circle cx="${sun}" cy="190" r="56" fill="#fff" opacity=".55"/>${hills}<path d="M0 730Q600 690 1200 730V900H0Z" fill="url(#g)"/>
<g transform="translate(${600 - (x + w / 2) * k} ${860 - (y + h) * k}) scale(${k})"><polygon points="${b.base}" fill="#9C744F" opacity=".7"/><g stroke="#E0A02A" stroke-width="1.8" fill="none"><path d="M${c.x - 3} ${c.y0}V${c.y1}M${c.x + 3} ${c.y0}V${c.y1}M${c.reachL + 40} ${c.y1}H${c.reachR}M${c.x} ${c.y1 - 18}L${c.reachL + 46} ${c.y1}M${c.x} ${c.y1 - 18}L${c.reachR - 20} ${c.y1}"/></g>${f}</g></svg>`
}
const out = '../api/database/demo'
mkdirSync(out, { recursive: true })
const shots: [number, number, number[]][] = [[0, 3, [45, 78, 100]], [1, 6, [30, 44, 62]], [2, 2, [8, 20, 34]], [3, 1, [60, 100, 100]]]
const skies: [string, string][] = [['#8DB7D9', '#F2E3D2'], ['#6FA3CF', '#DCE9F0'], ['#E8A06A', '#FBE3CB']]
for (const [site, floors, steps] of shots) for (const [i, p] of steps.entries())
  await sharp(Buffer.from(scene(floors, p, skies[(i + site) % 3], 250 + 330 * i))).resize(1200).webp({ quality: 80 }).toFile(`${out}/site${site}-${i}.webp`)

const L = (d: string, w = 7) => `<path d="${d}" stroke="#2B3A55" stroke-width="${w}" fill="none"/>`
const plan = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900"><rect width="1200" height="900" fill="#fff"/>${L('M150 150H1050V730H150Z', 11)}${L('M520 150V420M150 420H400M480 420H700M780 420H1050M780 420V730M520 540V730')}${L('M400 420A80 80 0 0 1 480 420M700 420A80 80 0 0 1 780 420', 2)}
<g font-family="Arial" font-size="26" fill="#2B3A55" text-anchor="middle"><text x="330" y="290">Bedroom 1</text><text x="790" y="290">Living</text><text x="330" y="600">Kitchen</text><text x="650" y="650">Stairs</text><text x="915" y="590">Bedroom 2</text><text x="600" y="830" font-size="22">FIRST FLOOR PLAN, demo drawing, not for construction</text></g></svg>`
await sharp(Buffer.from(plan)).webp({ quality: 90 }).toFile(`${out}/plan.webp`)
