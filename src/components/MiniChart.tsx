import { useState } from 'react'

/** Small dependency-free SVG chart: bars for categories, a line for time. Values are labelled for screen readers. */
export function MiniChart({ series, kind, unit }: { series: { label: string; value: number }[]; kind: 'bar' | 'line'; unit: string }) {
  const [hover, setHover] = useState<number | null>(null)
  if (!series.length) return <p className="text-sm text-muted-foreground">No data.</p>
  const max = Math.max(...series.map((s) => s.value), unit === '%' ? 100 : 0) || 1
  const W = 640; const H = 240; const pad = { l: 44, r: 8, t: 12, b: 48 }
  const iw = W - pad.l - pad.r; const ih = H - pad.t - pad.b
  const x = (i: number) => pad.l + (kind === 'bar' ? (i + 0.5) * (iw / series.length) : (i / Math.max(1, series.length - 1)) * iw)
  const y = (v: number) => pad.t + ih - (v / max) * ih
  const fmt = (v: number) => (unit === '%' ? `${v}%` : unit === 'count' ? String(v) : v.toLocaleString())
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(max * t))
  const bw = Math.max(4, (iw / series.length) * 0.65)
  const step = Math.ceil(series.length / 12)
  return (
    <figure className="w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={series.map((s) => `${s.label}: ${fmt(s.value)}`).join('; ')}>
        {ticks.map((t) => <g key={t}><line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--border)" /><text x={pad.l - 6} y={y(t) + 4} fontSize="11" textAnchor="end" fill="var(--muted-foreground)">{fmt(t)}</text></g>)}
        {kind === 'bar' ? series.map((s, i) => <rect key={s.label} x={x(i) - bw / 2} y={y(s.value)} width={bw} height={Math.max(1, pad.t + ih - y(s.value))} rx="3" fill="var(--brand)" opacity={hover === null || hover === i ? 1 : 0.45} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />)
          : <><polyline fill="none" stroke="var(--brand)" strokeWidth="2.5" points={series.map((s, i) => `${x(i)},${y(s.value)}`).join(' ')} />{series.map((s, i) => <circle key={s.label} cx={x(i)} cy={y(s.value)} r={hover === i ? 5 : 3} fill="var(--brand)" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />)}</>}
        {series.map((s, i) => i % step === 0 && <text key={s.label} x={x(i)} y={H - pad.b + 16} fontSize="10" textAnchor="end" transform={`rotate(-35 ${x(i)} ${H - pad.b + 16})`} fill="var(--muted-foreground)">{s.label.length > 14 ? `${s.label.slice(0, 13)}…` : s.label}</text>)}
        {hover !== null && <text x={x(hover)} y={y(series[hover].value) - 8} fontSize="12" fontWeight="600" textAnchor="middle" fill="var(--foreground)">{fmt(series[hover].value)}</text>}
      </svg>
    </figure>
  )
}
