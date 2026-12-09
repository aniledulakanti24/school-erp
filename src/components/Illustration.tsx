// Original flat illustrations for welcome banners and empty states. Drawn in the theme colours, no external artwork.
import { cn } from '@/lib/utils'

export type IllustrationKind = 'student' | 'parent' | 'teacher' | 'office'
const SKIN = '#c98b62'
const SKIN2 = '#a8714f'
const HAIR = '#2b2340'

function Desk() {
  return <><rect x="20" y="148" width="200" height="8" rx="4" fill="var(--coral)" opacity="0.85" /><rect x="40" y="156" width="6" height="22" rx="2" fill="var(--coral)" opacity="0.5" /><rect x="194" y="156" width="6" height="22" rx="2" fill="var(--coral)" opacity="0.5" /></>
}
function Bubble({ x, y, w = 46, tone = 'var(--brand)' }: { x: number; y: number; w?: number; tone?: string }) {
  return <g><rect x={x} y={y} width={w} height="26" rx="6" fill={tone} /><rect x={x + 7} y={y + 7} width={w * 0.45} height="4" rx="2" fill="#fff" opacity="0.9" /><rect x={x + 7} y={y + 15} width={w * 0.7} height="4" rx="2" fill="#fff" opacity="0.6" /><path d={`M${x + 10} ${y + 26} l6 7 l2 -7 z`} fill={tone} /></g>
}

export function Illustration({ kind, className }: { kind: IllustrationKind; className?: string }) {
  return (
    <svg viewBox="0 0 240 180" className={cn('h-36 w-auto', className)} role="img" aria-hidden="true">
      <circle cx="120" cy="96" r="78" fill="var(--brand)" opacity="0.08" />
      {kind === 'student' && <>
        <Bubble x={22} y={36} />
        <Bubble x={176} y={58} w={44} tone="var(--coral)" />
        <path d="M84 148 q0 -46 36 -46 q36 0 36 46 z" fill="var(--brand)" />
        <rect x="112" y="92" width="16" height="14" rx="5" fill={SKIN} />
        <circle cx="120" cy="74" r="22" fill={SKIN} />
        <path d="M97 72 q2 -26 25 -25 q22 1 22 25 q-6 -12 -22 -12 q-16 0 -25 12z" fill={HAIR} />
        <circle cx="112" cy="76" r="5.5" fill="none" stroke={HAIR} strokeWidth="2" /><circle cx="128" cy="76" r="5.5" fill="none" stroke={HAIR} strokeWidth="2" /><path d="M117.5 76 h5" stroke={HAIR} strokeWidth="2" />
        <path d="M114 87 q6 4 12 0" stroke={SKIN2} strokeWidth="2" fill="none" strokeLinecap="round" />
        <rect x="96" y="122" width="48" height="30" rx="4" fill="#fff" stroke="var(--border-strong)" />
        <rect x="102" y="128" width="36" height="18" rx="2" fill="var(--lilac)" opacity="0.5" />
        <Desk />
      </>}
      {kind === 'parent' && <>
        <Bubble x={18} y={34} tone="var(--coral)" />
        <path d="M58 150 q0 -44 32 -44 q32 0 32 44 z" fill="var(--coral)" />
        <rect x="83" y="96" width="14" height="13" rx="5" fill={SKIN2} />
        <circle cx="90" cy="80" r="19" fill={SKIN2} />
        <path d="M70 84 q-2 -30 20 -30 q22 0 20 30 q-2 -18 -20 -18 q-18 0 -20 18z" fill={HAIR} />
        <path d="M84 90 q6 4 12 0" stroke="#7a4f36" strokeWidth="2" fill="none" strokeLinecap="round" />
        <rect x="112" y="112" width="20" height="34" rx="4" fill="#23253b" /><rect x="115" y="116" width="14" height="24" rx="2" fill="var(--brand)" />
        <path d="M136 150 q0 -30 24 -30 q24 0 24 30 z" fill="var(--brand)" />
        <rect x="155" y="112" width="10" height="10" rx="4" fill={SKIN} />
        <circle cx="160" cy="100" r="15" fill={SKIN} />
        <path d="M145 98 q1 -18 15 -18 q15 0 15 18 q-4 -8 -15 -8 q-11 0 -15 8z" fill={HAIR} />
        <path d="M155 106 q5 3 10 0" stroke={SKIN2} strokeWidth="2" fill="none" strokeLinecap="round" />
        <rect x="170" y="44" width="40" height="40" rx="8" fill="#fff" stroke="var(--border-strong)" /><path d="M180 64 l7 7 l13 -15" stroke="var(--success)" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="20" y="150" width="200" height="6" rx="3" fill="var(--lilac)" opacity="0.4" />
      </>}
      {kind === 'teacher' && <>
        <rect x="120" y="30" width="100" height="64" rx="6" fill="#fff" stroke="var(--border-strong)" />
        <path d="M134 74 l18 -18 l14 12 l22 -24" stroke="var(--brand)" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="132" y="40" width="30" height="5" rx="2.5" fill="var(--coral)" />
        <path d="M56 152 q0 -46 34 -46 q34 0 34 46 z" fill="var(--lilac)" />
        <rect x="83" y="96" width="14" height="14" rx="5" fill={SKIN} />
        <circle cx="90" cy="78" r="21" fill={SKIN} />
        <path d="M68 78 q0 -28 22 -28 q22 0 22 28 q0 10 -6 16 l0 -16 q-6 -10 -16 -10 q-10 0 -16 10 l0 16 q-6 -6 -6 -16z" fill={HAIR} />
        <path d="M84 90 q6 4 12 0" stroke={SKIN2} strokeWidth="2" fill="none" strokeLinecap="round" />
        <path d="M112 120 l18 -26" stroke={SKIN} strokeWidth="8" strokeLinecap="round" /><path d="M130 94 l8 -10" stroke="#23253b" strokeWidth="3" strokeLinecap="round" />
        <Bubble x={20} y={40} tone="var(--coral)" w={42} />
        <rect x="20" y="152" width="200" height="6" rx="3" fill="var(--lilac)" opacity="0.4" />
      </>}
      {kind === 'office' && <>
        <rect x="132" y="50" width="78" height="96" rx="6" fill="#fff" stroke="var(--border-strong)" />
        <path d="M128 54 l43 -26 l43 26z" fill="var(--coral)" />
        {[0, 1, 2].map((r) => [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={142 + c * 22} y={66 + r * 22} width="14" height="14" rx="2" fill="var(--lilac)" opacity="0.45" />))}
        <rect x="163" y="128" width="16" height="18" rx="2" fill="var(--brand)" />
        <path d="M40 150 q0 -42 32 -42 q32 0 32 42 z" fill="var(--brand)" />
        <rect x="65" y="100" width="14" height="12" rx="5" fill={SKIN2} />
        <circle cx="72" cy="84" r="19" fill={SKIN2} />
        <path d="M53 82 q1 -24 19 -24 q19 0 19 24 q-6 -10 -19 -10 q-13 0 -19 10z" fill={HAIR} />
        <path d="M66 92 q6 4 12 0" stroke="#7a4f36" strokeWidth="2" fill="none" strokeLinecap="round" />
        <rect x="58" y="126" width="56" height="26" rx="4" fill="#fff" stroke="var(--border-strong)" /><rect x="64" y="132" width="24" height="4" rx="2" fill="var(--coral)" /><rect x="64" y="140" width="40" height="4" rx="2" fill="var(--lilac)" />
        <Bubble x={18} y={34} w={44} />
        <rect x="20" y="152" width="200" height="6" rx="3" fill="var(--lilac)" opacity="0.4" />
      </>}
    </svg>
  )
}
