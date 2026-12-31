import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { useMemo, useRef } from 'react'
import { building } from '../lib/building'
import { t } from '../lib/i18n'

const FILL = {
  done: { left: '#D9D0C7', right: '#B5A99D', top: '#EFE9E3', slabL: '#F3EEE9', slabR: '#C9BEB3', glassL: '#4A4038', glassR: '#332B25' },
  now: { left: '#FFC79E', right: '#F79A5C', top: '#FFE1CB', slabL: '#F4590B', slabR: '#D04600', glassL: '#C23F00', glassR: '#9C3200' },
}

/** Rises floor by floor on first view, then stays still. Progress is announced as text for screen readers. */
export function Building({ floors, progress, crane = true, animate = true, className }: { floors: number; progress: number; crane?: boolean; animate?: boolean; className?: string }) {
  const ref = useRef<SVGSVGElement>(null)
  const b = useMemo(() => building(floors, progress), [floors, progress])

  useGSAP(() => {
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    gsap.from('.sv-floor', { y: -34, opacity: 0, duration: 0.55, stagger: 0.07, ease: 'power3.out', clearProps: 'transform,opacity' })
    if (crane) gsap.fromTo('.sv-load', { x: 0 }, { x: 46, duration: 7, ease: 'sine.inOut', yoyo: true, repeat: 3 })
  }, { scope: ref, dependencies: [floors, progress] })

  const c = b.crane
  return (
    <svg ref={ref} viewBox={b.viewBox.join(' ')} className={className} role="img" aria-label={t('Building drawing, {0}% complete', progress)}>
      <polygon points={b.base} fill="#E9DFD6" opacity="0.75" />
      {crane && (
        <g stroke="#F4A623" strokeLinecap="round" fill="none">
          <path d={`M${c.x - 3} ${c.y0}V${c.y1}M${c.x + 3} ${c.y0}V${c.y1}`} strokeWidth="1.6" />
          <path d={Array.from({ length: Math.floor((c.y0 - c.y1) / 9) }, (_, i) => `M${c.x - 3} ${c.y0 - i * 9}L${c.x + 3} ${c.y0 - i * 9 - 9}`).join('')} strokeWidth="1" />
          <path d={`M${c.reachL + 40} ${c.y1}H${c.reachR}M${c.reachL + 40} ${c.y1 - 6}H${c.reachR - 14}L${c.reachR} ${c.y1}M${c.x} ${c.y1 - 18}L${c.reachL + 46} ${c.y1 - 6}M${c.x} ${c.y1 - 18}L${c.reachR - 30} ${c.y1 - 6}M${c.x} ${c.y1}V${c.y1 - 18}`} strokeWidth="1.5" />
          <rect x={c.reachL + 36} y={c.y1} width="13" height="9" fill="#C23F00" stroke="none" />
          <g className="sv-load"><path d={`M${c.x + 34} ${c.y1}V${c.y1 + 20}`} strokeWidth="0.9" stroke="#6D645C" /><rect x={c.x + 27} y={c.y1 + 20} width="14" height="4" fill="#F4590B" stroke="none" /></g>
        </g>
      )}
      {b.floors.map((f) => (
        <g key={f.index} className="sv-floor">
          {f.state === 'next'
            ? f.outline.map((o, i) => <polyline key={i} points={o} fill="none" stroke="#B9A797" strokeWidth="1.1" strokeDasharray="3 4" />)
            : f.shapes.map((s, i) => <polygon key={i} points={s.points} fill={FILL[f.state as 'done' | 'now'][s.kind]} />)}
          {f.poles.map(([p, q], i) => <line key={i} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke="#FFB020" strokeWidth="1.4" />)}
        </g>
      ))}
    </svg>
  )
}
