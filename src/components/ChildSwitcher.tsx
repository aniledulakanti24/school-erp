import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

export type SwitchKid = { id: string; name: string; fullName?: string; section?: string; photo?: string }

const BG = ['#5b67f1', '#f2787a', '#8e94f2', '#7b6cf0', '#4f8bf0', '#e7739b']
const SKIN = ['#c98b62', '#a8714f', '#e0ac85', '#8d5a3b']

/** An original drawn child face, used until the school uploads a real photo. Varies by name so siblings look different. */
function DrawnFace({ name, className }: { name: string; className: string }) {
  const h = [...name].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0
  const bg = BG[h % BG.length]
  const skin = SKIN[(h >> 3) % SKIN.length]
  const style = (h >> 5) % 3
  return (
    <svg viewBox="0 0 64 64" className={cn('shrink-0 rounded-full', className)} aria-hidden="true">
      <rect width="64" height="64" fill={bg} />
      <path d="M12 64 q0 -18 20 -18 q20 0 20 18z" fill="#fff" opacity="0.9" />
      <rect x="27" y="38" width="10" height="9" rx="4" fill={skin} />
      <circle cx="32" cy="29" r="14" fill={skin} />
      {style === 0 && <path d="M18 28 q0 -16 14 -16 q14 0 14 16 q-4 -8 -14 -8 q-10 0 -14 8z" fill="#2b2340" />}
      {style === 1 && <><path d="M17 30 q-1 -18 15 -18 q16 0 15 18 l-3 -8 q-12 -4 -24 0z" fill="#2b2340" /><circle cx="17" cy="34" r="4" fill="#2b2340" /><circle cx="47" cy="34" r="4" fill="#2b2340" /></>}
      {style === 2 && <path d="M18 26 q2 -14 14 -14 q12 0 14 14 q-6 -4 -9 -9 q-5 6 -19 9z" fill="#3a2a1e" />}
      <circle cx="27" cy="30" r="1.8" fill="#2b2340" /><circle cx="37" cy="30" r="1.8" fill="#2b2340" />
      <path d="M28 35 q4 3 8 0" stroke="#7a4f36" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  )
}

export function Face({ kid, className }: { kid: SwitchKid; className: string }) {
  return kid.photo
    ? <img src={kid.photo} alt="" className={cn('shrink-0 rounded-full object-cover', className)} />
    : <DrawnFace name={kid.fullName ?? kid.name} className={className} />
}

/** A learner's picture anywhere in the app: their photo, or the drawn face until one is uploaded. */
export function LearnerFace({ name, photo, className = 'size-8' }: { name: string; photo?: string; className?: string }) {
  return <Face kid={{ id: name, name, photo }} className={className} />
}

/** Photo circles: tap a face. Used on wider screens; `small` fits beside a page title. */
function Circles({ kids, value, onChange, small }: { kids: SwitchKid[]; value: string; onChange: (id: string) => void; small?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Choose child" className={cn('flex flex-wrap', small ? 'gap-2' : 'gap-5')}>
      {kids.map((k) => {
        const on = k.id === value
        return (
          <button key={k.id} role="radio" aria-checked={on} onClick={() => onChange(k.id)}
            className={cn('group flex flex-col items-center rounded-2xl p-1 text-center transition-opacity focus-visible:outline-2 focus-visible:outline-brand', small ? 'w-16' : 'w-24', on ? 'opacity-100' : 'opacity-60 hover:opacity-100')}>
            <span className={cn('rounded-full transition-colors', small ? 'p-0.5' : 'p-1', on ? (small ? 'ring-2 ring-brand' : 'ring-[3px] ring-brand') : 'ring-2 ring-transparent group-hover:ring-border-strong')}>
              <Face kid={k} className={small ? 'size-12 text-sm' : 'size-16 text-xl'} />
            </span>
            <span className={cn('mt-1.5 block max-w-full truncate', small ? 'text-[12px]' : 'text-[14px]', on ? 'font-semibold text-foreground' : 'font-medium')}>{k.name}</span>
            {k.section && !small && <span className="block max-w-full truncate text-[11px] text-muted-foreground">{k.section}</span>}
          </button>
        )
      })}
    </div>
  )
}

/** For the profile panel: the chosen child large in the middle, brothers and sisters as smaller faces on either side. */
export function ProfileSwitcher({ kids, value, onChange }: { kids: SwitchKid[]; value: string; onChange: (id: string) => void }) {
  const idx = Math.max(0, kids.findIndex((k) => k.id === value))
  const kid = kids[idx]
  const others = kids.filter((_, i) => i !== idx)
  const left = others.slice(0, Math.floor(others.length / 2))
  const right = others.slice(Math.floor(others.length / 2))
  return (
    <div role="radiogroup" aria-label="Choose child" className="flex items-center justify-center gap-2">
      {Array.from({ length: right.length - left.length }, (_, i) => <span key={`pad${i}`} className="w-14" aria-hidden />)}
      {left.map((k) => <SmallFace key={k.id} k={k} onChange={onChange} />)}
      <span role="radio" aria-checked aria-label={kid.name} className="rounded-full border-2 border-dashed border-brand/40 p-1.5"><Face kid={kid} className="size-20 text-xl" /></span>
      {right.map((k) => <SmallFace key={k.id} k={k} onChange={onChange} />)}
    </div>
  )
}

function SmallFace({ k, onChange }: { k: SwitchKid; onChange: (id: string) => void }) {
  return (
    <button role="radio" aria-checked={false} onClick={() => onChange(k.id)} title={`Show ${k.name}`}
      className="group flex w-14 flex-col items-center opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-2 focus-visible:outline-brand">
      <span className="rounded-full p-0.5 ring-2 ring-transparent group-hover:ring-brand/40"><Face kid={k} className="size-11 text-sm" /></span>
      <span className="mt-1 block max-w-full truncate text-[11px] font-medium text-muted-foreground">{k.name}</span>
    </button>
  )
}

/** Swipe card: one child at a time, swipe or tap the arrows like flicking through photos. Used on phones. */
function Swipe({ kids, value, onChange }: { kids: SwitchKid[]; value: string; onChange: (id: string) => void }) {
  const idx = Math.max(0, kids.findIndex((k) => k.id === value))
  const start = useRef<number | null>(null)
  const [drag, setDrag] = useState(0)
  const go = (i: number) => { if (i >= 0 && i < kids.length) onChange(kids[i].id) }
  const moved = useRef(0)
  const move = (x: number) => { if (start.current !== null) { moved.current = x - start.current; setDrag(moved.current) } }
  const end = () => {
    if (moved.current < -40) go(idx + 1)
    else if (moved.current > 40) go(idx - 1)
    start.current = null
    moved.current = 0
    setDrag(0)
  }
  return (
    <div aria-roledescription="carousel" aria-label="Choose child">
      <div className="relative overflow-hidden rounded-2xl"
        onTouchStart={(e) => { start.current = e.touches[0].clientX }}
        onTouchMove={(e) => move(e.touches[0].clientX)}
        onTouchEnd={end} onTouchCancel={end}>
        <div className={cn('flex', drag === 0 && 'transition-transform duration-300 ease-out')} style={{ transform: `translateX(calc(${-idx * 100}% + ${drag}px))` }}>
          {kids.map((k, i) => (
            <div key={k.id} className="flex w-full shrink-0 items-center gap-3 bg-brand px-3 py-3 text-white" aria-hidden={i !== idx}>
              <button aria-label="Previous child" onClick={() => go(i - 1)} className={cn('rounded-full p-1.5', i === 0 ? 'invisible' : 'hover:bg-white/15')} tabIndex={i === idx ? 0 : -1}><ChevronLeft className="size-5" /></button>
              <span className="rounded-full bg-white/25 p-0.5"><Face kid={k} className="size-12 text-base" /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px] font-semibold">{k.name}</span>
                {k.section && <span className="block truncate text-[12px] text-white/80">{k.section}</span>}
              </span>
              <button aria-label="Next child" onClick={() => go(i + 1)} className={cn('rounded-full p-1.5', i === kids.length - 1 ? 'invisible' : 'hover:bg-white/15')} tabIndex={i === idx ? 0 : -1}><ChevronRight className="size-5" /></button>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-center gap-1.5">
        {kids.map((k, i) => <button key={k.id} aria-label={`Show ${k.name}`} onClick={() => go(i)} className={cn('h-1.5 rounded-full transition-all', i === idx ? 'w-5 bg-brand' : 'w-1.5 bg-lilac/50')} />)}
      </div>
    </div>
  )
}

/**
 * How a parent moves between their children: photo circles on wide screens, a swipe card on phones.
 * `mode` forces one style (the phone app always swipes). Renders nothing for a single child.
 */
export function ChildSwitcher({ kids, value, onChange, mode = 'auto', className }: { kids: SwitchKid[]; value: string; onChange: (id: string) => void; mode?: 'auto' | 'circles' | 'small' | 'swipe'; className?: string }) {
  if (kids.length < 2) return null
  if (mode === 'circles' || mode === 'small') return <div className={className}><Circles kids={kids} value={value} onChange={onChange} small={mode === 'small'} /></div>
  if (mode === 'swipe') return <div className={className}><Swipe kids={kids} value={value} onChange={onChange} /></div>
  return <AutoSwitcher kids={kids} value={value} onChange={onChange} className={className} />
}

/** Phones: swipe card in place. Wider screens: faces in the top-right corner of the page header, or in place if the page has no header. */
function AutoSwitcher({ kids, value, onChange, className }: { kids: SwitchKid[]; value: string; onChange: (id: string) => void; className?: string }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => { setSlot(document.querySelector<HTMLElement>('main [data-child-slot]')) }, [])
  const faces = <Circles kids={kids} value={value} onChange={onChange} small />
  return (
    <>
      <div className={cn(className, 'md:hidden')}><Swipe kids={kids} value={value} onChange={onChange} /></div>
      {slot ? createPortal(faces, slot) : <div className={cn(className, 'hidden md:block')}><Circles kids={kids} value={value} onChange={onChange} /></div>}
    </>
  )
}

/** Shape a dashboard learner into what the switcher needs. */
export const toSwitchKid = (l: { id: string; firstName: string; lastName: string; sectionName: string; photo?: string }): SwitchKid =>
  ({ id: l.id, name: l.firstName, fullName: `${l.firstName} ${l.lastName}`, section: l.sectionName, photo: l.photo })
