/**
 * The Site View building. One drawing, driven by real progress:
 * finished floors are solid, the floor in hand is orange, floors to come are only an outline.
 * Pure geometry, so the app and the image script share it.
 */
export type Pt = [number, number]
export interface Shape { points: string; kind: 'left' | 'right' | 'top' | 'slabL' | 'slabR' | 'glassL' | 'glassR' }
export interface Floor { index: number; state: 'done' | 'now' | 'next'; shapes: Shape[]; outline: string[]; poles: [Pt, Pt][] }

const W = 118, D = 92, H = 38, SLAB = 5
const C = Math.cos(Math.PI / 6), S = 0.5
const iso = (x: number, y: number, z: number): Pt => [+((x - y) * C).toFixed(1), +((x + y) * S - z).toFixed(1)]
const poly = (...p: Pt[]) => p.map((q) => q.join(',')).join(' ')

export function building(floors: number, progress: number) {
  const n = Math.min(7, Math.max(2, floors + 1)) // ground floor plus upper floors, capped so it stays readable
  const built = (progress / 100) * n
  const list: Floor[] = []

  for (let i = 0; i < n; i++) {
    const z = i * H, top = z + H
    const state = built >= i + 1 - 1e-9 ? 'done' : built > i || (i === 0 && progress === 0) ? 'now' : 'next'
    const shapes: Shape[] = []
    // Left face runs along x at y = D. Right face runs along y at x = W.
    shapes.push({ kind: 'left', points: poly(iso(0, D, z), iso(W, D, z), iso(W, D, top), iso(0, D, top)) })
    shapes.push({ kind: 'right', points: poly(iso(W, D, z), iso(W, 0, z), iso(W, 0, top), iso(W, D, top)) })
    const bay = (a: number, b: number, k: number, count: number): [number, number] => { const w = (b - a) / count; return [a + w * k + w * 0.16, a + w * (k + 1) - w * 0.16] }
    for (let k = 0; k < 4; k++) { const [a, b] = bay(0, W, k, 4); shapes.push({ kind: 'glassL', points: poly(iso(a, D, z + 7), iso(b, D, z + 7), iso(b, D, top - 9), iso(a, D, top - 9)) }) }
    for (let k = 0; k < 3; k++) { const [a, b] = bay(0, D, k, 3); shapes.push({ kind: 'glassR', points: poly(iso(W, b, z + 7), iso(W, a, z + 7), iso(W, a, top - 9), iso(W, b, top - 9)) }) }
    // The slab edge sticks out a little, which gives each floor its shadow line.
    const o = 3
    shapes.push({ kind: 'slabL', points: poly(iso(-o, D + o, top - SLAB), iso(W + o, D + o, top - SLAB), iso(W + o, D + o, top), iso(-o, D + o, top)) })
    shapes.push({ kind: 'slabR', points: poly(iso(W + o, D + o, top - SLAB), iso(W + o, -o, top - SLAB), iso(W + o, -o, top), iso(W + o, D + o, top)) })
    shapes.push({ kind: 'top', points: poly(iso(-o, -o, top), iso(W + o, -o, top), iso(W + o, D + o, top), iso(-o, D + o, top)) })

    const outline = [poly(iso(0, D, top), iso(W, D, top), iso(W, 0, top), iso(0, 0, top), iso(0, D, top)), poly(iso(0, D, z), iso(0, D, top)), poly(iso(W, D, z), iso(W, D, top)), poly(iso(W, 0, z), iso(W, 0, top))]
    const poles: [Pt, Pt][] = []
    if (state === 'now') {
      for (let k = 0; k <= 5; k++) poles.push([iso((W / 5) * k, D + 9, z - 4), iso((W / 5) * k, D + 9, top + 8)])
      for (let k = 0; k <= 4; k++) poles.push([iso(W + 9, (D / 4) * k, z - 4), iso(W + 9, (D / 4) * k, top + 8)])
      for (const h of [z + 10, z + 28]) { poles.push([iso(0, D + 9, h), iso(W, D + 9, h)]); poles.push([iso(W + 9, D, h), iso(W + 9, 0, h)]) }
    }
    list.push({ index: i, state, shapes, outline, poles })
  }

  const height = n * H
  const base = poly(iso(-22, -22, 0), iso(W + 26, -22, 0), iso(W + 26, D + 26, 0), iso(-22, D + 26, 0))
  const minX = iso(-22, D + 26, 0)[0] - 6, maxX = iso(W + 26, -22, 0)[0] + 6
  const mast = iso(-14, -14, 0)
  const craneTop = -(height + 34)
  const minY = Math.min(craneTop - 22, -height - 20), maxY = iso(W + 26, D + 26, 0)[1] + 10
  return { floors: list, base, viewBox: [minX, minY, maxX - minX, maxY - minY] as const, crane: { x: mast[0], y0: mast[1], y1: craneTop, reachL: minX + 14, reachR: maxX - 16 } }
}
