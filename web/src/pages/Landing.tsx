import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import LocomotiveScroll from 'locomotive-scroll'
import 'locomotive-scroll/dist/locomotive-scroll.css'
import { ArrowRight, Camera, ClipboardList, Package, TriangleAlert, Users } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSignup } from '../lib/signup'
import { Building } from '../ui/Building'
import { Meter } from '../ui/kit'
import { Logo } from '../ui/Shell'

gsap.registerPlugin(ScrollTrigger)

const PEOPLE: [string, string][] = [
  ['Owner', 'Open the app and see which site needs you today, what you owe and who owes you.'],
  ['Supervisor', 'Speak the daily report, add a photo, mark attendance. No signal needed.'],
  ['Accountant', 'Every bill has a number, a photo and an approval. Balances match on every screen.'],
  ['Storekeeper', 'Count the delivery once. Stock, order and supplier bill all update together.'],
  ['Engineer', 'Everyone builds from the approved drawing, and the old revisions are still there.'],
  ['Homeowner', 'Watch your home rise, see what you have paid and approve choices from your phone.'],
]
const cta = 'inline-flex h-14 items-center gap-2 rounded-full px-7 text-lg font-medium transition active:scale-[0.97]'

/** The only page with scroll effects. The app itself uses native scrolling, so it stays quick on cheap phones. */
export default function Landing() {
  const root = useRef<HTMLDivElement>(null)
  const [pc, setPc] = useState(12)

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const loco = new LocomotiveScroll({ lenisOptions: { duration: 1 }, scrollCallback: ScrollTrigger.update })
    return () => loco.destroy()
  }, [])

  useGSAP(() => {
    const mm = gsap.matchMedia()
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.from('.hero-line', { yPercent: 105, duration: 0.9, stagger: 0.09, ease: 'power4.out' })
      ScrollTrigger.create({ trigger: '.rise', start: 'top top', end: '+=1600', pin: true, scrub: true, onUpdate: (s) => setPc(12 + Math.round((s.progress * 88) / 4) * 4) })
      gsap.utils.toArray<HTMLElement>('.person').forEach((el) => gsap.from(el, { opacity: 0.12, scrollTrigger: { trigger: el, start: 'top 88%', end: 'top 58%', scrub: true } }))
    })
    mm.add('(prefers-reduced-motion: reduce)', () => setPc(72))
  }, { scope: root })

  const signup = useSignup()
  const begin = signup === false ? '/login' : '/start'

  return (
    <div ref={root} className="overflow-x-clip bg-ground">
      <div className="bg-linear-to-b from-[#ffd5ba] via-[#fbe9dd] to-ground">
        <header className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 md:px-10"><Logo /><Link to="/login" className="inline-flex h-11 items-center rounded-full bg-white px-5 font-medium">Sign in</Link></header>
        <section className="mx-auto max-w-7xl px-5 pt-12 pb-16 md:px-10 md:pt-20">
          <h1 className="text-[13.5vw] leading-[0.95] font-semibold tracking-[-0.045em] md:text-[9.4vw] xl:text-[136px]">{['Every project.', 'Every rupee.', 'Every update.'].map((l) => <span key={l} className="block overflow-hidden pb-[0.12em]"><span className="hero-line block">{l}</span></span>)}</h1>
          <div className="mt-8 flex flex-col gap-7 md:flex-row md:items-end md:justify-between"><p className="max-w-xl text-xl leading-relaxed">Site View runs your construction sites from one app: work, people, material, money and your client. In English, मराठी and हिन्दी, with or without signal.</p><div className="flex flex-wrap gap-3"><Link to={begin} className={`${cta} bg-ink text-white hover:bg-black`}>{signup === false ? 'Sign in' : 'Set up your company'} <ArrowRight className="size-5" /></Link></div></div>
        </section>
      </div>

      <section className="rise relative flex min-h-dvh flex-col justify-center overflow-hidden px-5 md:px-10">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-6 md:grid-cols-[1fr_1.2fr]">
          <div><p className="text-7xl font-semibold tracking-tighter tabular-nums md:text-9xl">{pc}%</p><h2 className="mt-3 text-3xl font-semibold tracking-tight md:text-5xl">Progress you can see.</h2><p className="mt-4 max-w-md text-lg text-mute">Each project is a building that rises with the real work. Solid floors are finished. Orange is today. The outline is still to come.</p><Meter value={pc} className="mt-7 max-w-md" label="Example progress" /></div>
          <Building floors={5} progress={pc} animate={false} className="mx-auto max-h-[46dvh] w-full md:max-h-[78dvh]" />
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-24 md:px-10 md:py-36">
        <h2 className="max-w-3xl text-4xl font-semibold tracking-tight md:text-6xl">A supervisor needs five buttons. So that is what they get.</h2>
        <div className="mt-12 grid grid-cols-2 gap-3 md:grid-cols-5">{([['Daily report', ClipboardList], ['Attendance', Users], ['Photos', Camera], ['Material', Package], ['Issue', TriangleAlert]] as const).map(([l, Icon], i) => <div key={l} className={i === 0 ? 'col-span-2 flex h-44 flex-col justify-between rounded-card bg-linear-to-br from-[#e85207] to-[#b93b00] p-6 text-white md:col-span-1 md:h-64' : 'flex h-44 flex-col justify-between rounded-card bg-white p-6 shadow-card md:h-64'}><Icon className={i ? 'size-9 text-ember' : 'size-9'} aria-hidden /><span className="text-xl font-semibold">{l}</span></div>)}</div>
      </section>

      <section className="bg-ink px-5 py-24 text-white md:px-10 md:py-36">
        <div className="mx-auto max-w-7xl"><h2 className="mb-14 text-xl text-[#ffb98c]">One project, a different view for each person</h2>
          <dl>{PEOPLE.map(([who, what]) => <div key={who} className="person grid gap-2 border-t border-white/15 py-8 md:grid-cols-[1fr_1.5fr] md:items-baseline"><dt className="text-4xl font-semibold tracking-tight md:text-6xl">{who}</dt><dd className="max-w-xl text-lg text-white/80 md:text-xl">{what}</dd></div>)}</dl></div>
      </section>

      <section className="relative overflow-hidden bg-linear-to-br from-[#e85207] to-[#a93500] px-5 py-24 text-white md:px-10 md:py-36">
        <div className="relative mx-auto max-w-7xl"><h2 className="text-5xl font-semibold tracking-tighter md:text-8xl">Your data is yours.</h2><p className="mt-6 max-w-2xl text-xl leading-relaxed">Download every record, photo and bill, any day, in files Excel can open. No calls, no waiting and no asking.</p><Link to={begin} className={`${cta} mt-10 bg-white text-ember hover:bg-peach`}>{signup === false ? 'Sign in' : 'Set up your company'} <ArrowRight className="size-5" /></Link></div>
      </section>
      <footer className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-10 text-mute md:px-10"><Logo className="text-ink" /><p>See every detail. Control every project.</p></footer>
    </div>
  )
}
