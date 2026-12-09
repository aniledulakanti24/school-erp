import { useEffect, useState, type CSSProperties } from 'react'

const calm = () => typeof window !== 'undefined' && (window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('a11y-calm'))

/** Stagger index for the .anim-rise / .anim-pop / .anim-fill classes. */
export const stagger = (i: number) => ({ '--i': i }) as CSSProperties

/** Counts up from 0 to the value once, on mount. Shows the value straight away when motion is reduced. */
export function CountUp({ value, ms = 900 }: { value: number; ms?: number }) {
  const [n, setN] = useState(() => (calm() ? value : 0))
  useEffect(() => {
    if (calm()) { setN(value); return }
    let raf = 0
    const t0 = performance.now()
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / ms)
      setN(Math.round(value * (1 - Math.pow(1 - p, 3))))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, ms])
  return <>{n}</>
}

/** Small progress ring that draws itself in. */
export function Ring({ pct, size = 44, stroke = 5, color = 'var(--brand)', children }: { pct: number; size?: number; stroke?: number; color?: string; children?: React.ReactNode }) {
  const r = (size - stroke) / 2
  const len = 2 * Math.PI * r
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={len}
          strokeDashoffset={len * (1 - Math.max(0, Math.min(100, pct)) / 100)} className="anim-ring" style={{ '--ring-len': len } as CSSProperties} />
      </svg>
      <span className="absolute text-[11px] font-semibold tabular-nums">{children}</span>
    </span>
  )
}
