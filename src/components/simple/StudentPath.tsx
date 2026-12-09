import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, Flag, Lock, PlayCircle, Star } from 'lucide-react'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { topicLabel } from '@/lib/topics'
import { useSimple } from '@/i18n/simple'
import type { PracticeSet } from '@/types'
import { Skeleton } from '@/components/ui'
import { ReadAloud } from './ReadAloud'

type Topic = { id: string; name: string; pct: number | null }
type Mastery = { subjects: { courseId: string; name: string; topics: Topic[] }[]; focus: { courseId: string; topicId: string; topic: string }[] }

/** Learning as a path: finished topics ticked, today’s topic flagged, later ones locked. Stars come from practice. */
export function StudentPath({ learnerId, firstName, onPractise, greet = true }: { learnerId: string; firstName: string; onPractise: (p: { courseId: string; topicId: string; topic: string }) => void; greet?: boolean }) {
  const { s } = useSimple()
  const m = useQuery({ queryKey: ['mastery', learnerId], queryFn: () => api.get<Mastery>(`/mastery/${learnerId}`) })
  const prac = useQuery({ queryKey: ['practice', learnerId], queryFn: () => api.get<PracticeSet[]>(`/practice?learnerId=${learnerId}`) })
  const [pick, setPick] = useState<string | null>(null)
  if (!m.data) return <Skeleton className="h-96" />
  const subjects = m.data.subjects.filter((x) => x.topics.some((t) => t.pct !== null))
  const mission = m.data.focus[0] ?? (() => { const all = subjects.flatMap((x) => x.topics.filter((t) => t.pct !== null).map((t) => ({ courseId: x.courseId, topicId: t.id, topic: t.name, pct: t.pct! }))).sort((a, b) => a.pct - b.pct); return all[0] })()
  const subj = subjects.find((x) => x.courseId === (pick ?? mission?.courseId)) ?? subjects[0]
  const correct = (prac.data ?? []).reduce((a, p) => a + (p.score ?? 0), 0)
  const strong = subjects.reduce((a, x) => a + x.topics.filter((t) => (t.pct ?? 0) >= 75).length, 0)
  const stars = correct * 10 + strong * 5
  const current = subj?.topics.find((t) => t.id === mission?.topicId) ?? subj?.topics.find((t) => t.pct !== null && t.pct < 75)
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xl font-semibold">{greet ? s('hi', { name: firstName }) : s('today')}</p>
        <span className="flex items-center gap-1 rounded-full bg-warning/15 px-3 py-1 text-sm font-semibold text-warning"><Star className="size-4" />{stars} {s('stars')}</span>
      </div>
      {mission && (
        <div className="rounded-2xl bg-brand-soft p-4">
          <p className="text-[13px] font-medium text-brand">{s('mission')}</p>
          <p className="text-lg font-semibold">{topicLabel(mission.topic)}</p>
          <div className="mt-3 flex gap-2">
            <button onClick={() => onPractise(mission)} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-brand text-[15px] font-semibold text-brand-foreground"><PlayCircle className="size-5" />{s('start')}</button>
            <ReadAloud lines={[s('hi', { name: firstName }), `${s('mission')}: ${topicLabel(mission.topic)}`]} />
          </div>
        </div>
      )}
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{subjects.map((x) => (
        <button key={x.courseId} onClick={() => setPick(x.courseId)} className={cn('shrink-0 rounded-full border px-3.5 py-1.5 text-[13px] font-medium', subj?.courseId === x.courseId ? 'border-brand bg-brand text-brand-foreground' : 'border-border-strong bg-card')}>{x.name}</button>))}</div>
      {subj && (
        <ol className="relative mx-auto flex max-w-xs flex-col items-center">
          {subj.topics.map((t, i) => {
            const now = t.id === current?.id
            const done = (t.pct ?? 0) >= 75
            const locked = t.pct === null
            const shift = i % 2 === 0 ? '-translate-x-10' : 'translate-x-10'
            return (
              <li key={t.id} className={cn('flex flex-col items-center', shift)}>
                {i > 0 && <span className="h-5 w-1 rounded-full bg-border-strong" aria-hidden />}
                <button disabled={locked} onClick={() => onPractise({ courseId: subj.courseId, topicId: t.id, topic: t.name })} aria-label={`${topicLabel(t.name)}${t.pct !== null ? `, ${Math.round(t.pct)}%` : ''}`}
                  className={cn('flex items-center justify-center rounded-full [&_svg]:size-6', now ? 'size-16 border-4 border-brand bg-card text-brand' : done ? 'size-12 bg-success text-white' : locked ? 'size-12 bg-muted text-muted-foreground' : (t.pct ?? 0) < 50 ? 'size-12 bg-danger/15 text-danger' : 'size-12 bg-warning/20 text-warning')}>
                  {now ? <Flag /> : done ? <Check /> : locked ? <Lock /> : <span className="text-sm font-bold">{Math.round(t.pct!)}</span>}
                </button>
                <span className={cn('mt-1 max-w-32 text-center text-xs', now ? 'font-semibold' : 'text-muted-foreground')}>{topicLabel(t.name)}{now ? ` · ${s('now')}` : ''}</span>
              </li>)
          })}
        </ol>
      )}
    </div>
  )
}
