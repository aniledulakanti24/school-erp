import { useState, type CSSProperties } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Flame, Medal, Star, Trophy, BookOpen, Sparkles } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { HouseAward } from '@/types'
import { Button, Card, CardContent, CardHeader, CardTitle, Field, Input, PageHeader, Select, Skeleton, useToast } from '@/components/ui'
import { CountUp, stagger } from '@/components/motion'

type Data = { board: { house: string; points: number; members: number }[]; stars: { name: string; house?: string; points: number }[]; recent: (HouseAward & { name: string })[]; me: { name: string; house?: string; points: number; attendance: number; lessons: number; badges: string[] } | null }
const COLOR: Record<string, string> = { Ruby: '#e11d48', Sapphire: '#2563eb', Emerald: '#059669', Topaz: '#d97706' }
const GEM: Record<string, string> = { Ruby: '❤️', Sapphire: '💙', Emerald: '💚', Topaz: '🧡' }
const RANK = ['🥇', '🥈', '🥉']
const tint = (c: string | undefined, pct: number) => `color-mix(in oklab, ${c ?? 'var(--brand)'} ${pct}%, transparent)`

/** Houses, points, streaks and badges — recognition for effort and kindness, not just marks. */
export default function HousesPage() {
  const { user } = useMe()
  const f = useFormat()
  const q = useQuery({ queryKey: ['houses'], queryFn: () => api.get<Data>('/houses') })
  const [all, setAll] = useState(false)
  if (q.error) return <><PageHeader title="Houses & badges" /><Card className="p-6 text-sm text-muted-foreground">{errorMessage(q.error)}</Card></>
  if (!q.data) return <Skeleton className="h-96" />
  const d = q.data
  const top = Math.max(1, ...d.board.map((b) => b.points))
  const mine = d.me?.house
  const recent = all ? d.recent : d.recent.slice(0, 8)
  return (
    <>
      <PageHeader title="Houses & badges" description="Points for kindness, effort and teamwork" />
      {d.me && (
        <Card className="anim-rise group mb-5 overflow-hidden" style={{ background: `linear-gradient(120deg, ${tint(COLOR[mine ?? ''], 14)}, var(--card) 70%)`, borderColor: tint(COLOR[mine ?? ''], 35) }}>
          <div className="flex flex-wrap items-center gap-4 p-5">
            <span className="grid size-16 place-items-center rounded-3xl bg-white text-4xl shadow-sm transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110" aria-hidden>🏅</span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: COLOR[mine ?? ''] }}>{GEM[mine ?? ''] ?? '⭐'} {mine} house</p>
              <p className="text-xl font-semibold">{d.me.name}</p>
              <p className="text-sm text-muted-foreground">{d.me.points ? <>Has earned <b>{d.me.points}</b> points for {mine}</> : `Every kind act and good effort earns points for ${mine}`}</p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[{ n: d.me.attendance, l: 'days in a row', icon: <Flame className="size-4 animate-pulse text-warning" /> }, { n: d.me.lessons, l: 'lessons done', icon: <BookOpen className="size-4 text-brand" /> }, { n: d.me.points, l: 'house points', icon: <Sparkles className="size-4 text-coral" /> }].map((s, i) => (
                <div key={s.l} className="anim-pop rounded-2xl bg-card/90 px-3 py-2 text-center shadow-sm" style={stagger(i + 1)}>
                  <p className="flex items-center justify-center gap-1 text-xl font-bold tabular-nums">{s.icon}<CountUp value={s.n} /></p>
                  <p className="text-[11px] text-muted-foreground">{s.l}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-border/60 bg-card/60 px-5 py-3">
            <span className="text-xs font-medium text-muted-foreground">Badges</span>
            {d.me.badges.length ? d.me.badges.map((b, i) => (
              <span key={b} className="anim-pop flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-100 to-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200 transition-transform hover:-translate-y-0.5" style={stagger(i + 4)}><Star className="size-3 fill-amber-400 text-amber-500" />{b}</span>
            )) : <span className="text-xs text-muted-foreground">Come to school 5 days in a row for your first badge!</span>}
          </div>
        </Card>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Card className="anim-rise p-5" style={stagger(1)}>
            <p className="mb-4 flex items-center gap-2 font-semibold"><Trophy className="size-4 text-warning" />House cup</p>
            <div className="space-y-3">{d.board.map((b, i) => (
              <div key={b.house} className={cn('anim-rise rounded-2xl p-3 transition-colors', b.house === mine ? 'ring-2' : 'hover:bg-muted/40')} style={{ ...stagger(i + 2), ...(b.house === mine ? { background: tint(COLOR[b.house], 8), '--tw-ring-color': tint(COLOR[b.house], 40) } as CSSProperties : {}) }}>
                <div className="flex items-center gap-3">
                  <span className="grid size-9 place-items-center rounded-xl text-lg" style={{ background: tint(COLOR[b.house], 14) }}>{RANK[i] ?? GEM[b.house]}</span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 font-semibold">{b.house}{b.house === mine && <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white" style={{ background: COLOR[b.house] }}>Your house</span>}</p>
                    <p className="text-xs text-muted-foreground">{b.members} members</p>
                  </div>
                  <p className="text-lg font-bold tabular-nums" style={{ color: COLOR[b.house] }}><CountUp value={b.points} /> <span className="text-xs font-normal text-muted-foreground">pts</span></p>
                </div>
                <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-muted"><div className="anim-fill h-full rounded-full" style={{ width: `${(b.points / top) * 100}%`, background: `linear-gradient(90deg, ${tint(COLOR[b.house], 60)}, ${COLOR[b.house]})`, ...stagger(i) }} /></div>
              </div>
            ))}</div>
          </Card>
          <Card className="anim-rise p-5" style={stagger(2)}>
            <p className="mb-3 font-semibold">Recent points</p>
            <ul className="relative space-y-2 before:absolute before:bottom-2 before:left-[17px] before:top-2 before:w-px before:bg-border">{recent.map((a, i) => (
              <li key={a.id} className="anim-rise relative flex items-center gap-3" style={stagger(i + 3)}>
                <span className="relative grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold text-white ring-4 ring-card" style={{ background: COLOR[a.house] }}>+{a.points}</span>
                <div className="min-w-0 flex-1 rounded-xl px-2 py-1 transition-colors hover:bg-muted/50"><p className="truncate text-[13px]"><b className="font-medium">{a.name}</b> · {a.reason}</p><p className="text-[11px] text-muted-foreground">{a.house} · {f.date(a.at, { day: 'numeric', month: 'short' })}</p></div>
              </li>))}</ul>
            {d.recent.length > 8 && <button onClick={() => setAll(!all)} className="mt-3 text-xs font-medium text-brand hover:underline">{all ? 'Show fewer' : `Show all ${d.recent.length}`}</button>}
          </Card>
        </div>
        <div className="space-y-4">
          {(user.role === 'INST_ADMIN' || user.role === 'FACULTY') && <AwardForm />}
          <Card className="anim-rise p-5" style={stagger(2)}>
            <p className="mb-3 flex items-center gap-2 font-semibold"><Medal className="size-4 text-warning" />Star of the month</p>
            <ul className="space-y-1.5">{d.stars.map((s, i) => (
              <li key={i} className={cn('anim-rise flex items-center gap-3 rounded-xl px-2 py-1.5', i < 3 ? 'bg-warning/8' : 'hover:bg-muted/50')} style={stagger(i + 3)}>
                <span className="w-6 text-center text-base">{RANK[i] ?? <span className="text-xs text-muted-foreground">{i + 1}</span>}</span>
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{s.name}</span>
                <span className="size-2 rounded-full" style={{ background: COLOR[s.house ?? ''] }} title={s.house} />
                <span className="w-8 text-end text-sm font-semibold tabular-nums">{s.points}</span>
              </li>))}</ul>
          </Card>
        </div>
      </div>
    </>
  )
}

function AwardForm() {
  const qc = useQueryClient()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [learnerId, setLearnerId] = useState('')
  const [points, setPoints] = useState(5)
  const [reason, setReason] = useState('Helped a classmate')
  const found = useQuery({ queryKey: ['award-search', q], queryFn: () => api.get<{ items: { id: string; firstName: string; lastName: string }[] }>(`/learners?q=${encodeURIComponent(q)}&pageSize=6`), enabled: q.length >= 2 })
  const give = useMutation({ mutationFn: () => api.post<{ house: string }>('/houses/award', { learnerId, points, reason }), onSuccess: (r) => { toast(`+${points} for ${r.house}!`); void qc.invalidateQueries({ queryKey: ['houses'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Award points</CardTitle></CardHeader>
      <CardContent className="space-y-2">
        <Input aria-label="Find learner" placeholder="Type a name" value={q} onChange={(e) => { setQ(e.target.value); setLearnerId('') }} />
        <div className="flex flex-wrap gap-1">{found.data?.items.map((l) => <button key={l.id} onClick={() => { setLearnerId(l.id); setQ(`${l.firstName} ${l.lastName}`) }} className={`cursor-pointer rounded-full border px-2 py-0.5 text-xs ${learnerId === l.id ? 'border-brand bg-brand-soft' : 'border-border'}`}>{l.firstName} {l.lastName}</button>)}</div>
        <Field label="Points">{(id) => <Select id={id} value={points} onChange={(e) => setPoints(Number(e.target.value))}>{[3, 5, 10, 15].map((n) => <option key={n} value={n}>{n}</option>)}</Select>}</Field>
        <Field label="For">{(id) => <Input id={id} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        <Button className="w-full" disabled={!learnerId} loading={give.isPending} onClick={() => give.mutate()}>Award</Button>
      </CardContent>
    </Card>
  )
}
