import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Medal, Sparkles, Trophy } from 'lucide-react'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { ActivityAssessment, ActivityLevel } from '@/types'
import { Badge, Button, Card, Skeleton } from '@/components/ui'

export type LearnerActivities = {
  enrolments: { activity: { id: string; name: string; category: string; coachName: string; days: number[]; time: string; venue: string; skills: string[] }; status: 'ENROLLED' | 'WAITLIST'; level: ActivityLevel; joinedOn: string; attendance: { present: number; total: number }; assessments: ActivityAssessment[] }[]
  results: { competitionId: string; name: string; level: string; date: string; category: string; position: number | null; award: string }[]
  house: string | null; housePoints: number
}
export const LEVEL_LABEL: Record<ActivityLevel, string> = { BEGINNER: 'Beginner', INTERMEDIATE: 'Intermediate', ADVANCED: 'Advanced', COMPETITION: 'Competition-ready' }
export const LEVEL_STEP: Record<ActivityLevel, number> = { BEGINNER: 1, INTERMEDIATE: 2, ADVANCED: 3, COMPETITION: 4 }
export const useLearnerActivities = (id: string) => useQuery({ queryKey: ['activities', 'learner', id], queryFn: () => api.get<LearnerActivities>(`/activities/learner/${id}`) })

/** Activities, coach ratings, talent notes and competition results for one child. */
export function ActivitiesCard({ learnerId }: { learnerId: string }) {
  const f = useFormat()
  const q = useLearnerActivities(learnerId)
  const d = q.data
  return (
    <Card className="anim-rise p-4">
      <div className="mb-3 flex items-center gap-2"><p className="flex-1 text-sm font-semibold">Activities & achievements</p><Link to="/activities"><Button size="sm" variant="outline">{d?.enrolments.length ? 'All activities' : 'Explore activities'}</Button></Link></div>
      {!d ? <Skeleton className="h-40" /> : (
        <div className="space-y-3">
          {!d.enrolments.length && <div className="flex flex-col items-center gap-2 rounded-2xl bg-brand-soft/60 px-4 py-8 text-center"><span className="flex size-14 items-center justify-center rounded-full bg-card text-brand shadow-card"><Medal className="size-7" /></span><p className="text-[15px] font-semibold">Not in a club or sport yet</p><p className="max-w-xs text-sm text-muted-foreground">Pick one from Explore & join — the coach will share progress here.</p></div>}
          {d.enrolments.map((e) => { const last = e.assessments.at(-1); const pct = e.attendance.total ? Math.round((e.attendance.present / e.attendance.total) * 100) : null; return (
            <div key={e.activity.id} className="rounded-xl border border-border p-3">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1"><p className="text-[13px] font-semibold">{e.activity.name}</p><p className="text-xs text-muted-foreground">Coach {e.activity.coachName} · {e.activity.time}{pct !== null ? ` · ${pct}% attendance` : ''}</p></div>
                {e.status === 'WAITLIST' ? <Badge variant="warning">waitlist</Badge> : <Badge variant="info">{LEVEL_LABEL[e.level]}</Badge>}
              </div>
              {e.status === 'ENROLLED' && <div className="mt-2 flex gap-1" aria-label={`Level ${LEVEL_STEP[e.level]} of 4`}>{[1, 2, 3, 4].map((n) => <span key={n} className={cn('h-1.5 flex-1 rounded-full', n <= LEVEL_STEP[e.level] ? 'bg-brand' : 'bg-muted')} />)}</div>}
              {last && (
                <div className="mt-2.5 space-y-1">
                  <div className="flex flex-wrap gap-1">{Object.entries(last.scores).map(([k, v]) => <span key={k} className={cn('rounded-md px-1.5 py-0.5 text-[11px] font-medium', v >= 3 ? 'bg-success/10 text-success' : v === 2 ? 'bg-warning/10 text-warning' : 'bg-danger/10 text-danger')}>{k} {v}/4</span>)}</div>
                  <p className="text-xs text-muted-foreground">“{last.note}” — {last.by}, {last.term}</p>
                  {last.talent && <p className="flex items-start gap-1.5 rounded-lg bg-brand-soft px-2 py-1.5 text-xs font-medium text-brand"><Sparkles className="mt-0.5 size-3.5 shrink-0" />{last.talent}</p>}
                </div>
              )}
            </div>) })}
          {d.results.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Competitions</p>
              <ul className="space-y-1.5">{d.results.slice(0, 5).map((r) => <li key={r.competitionId} className="flex items-center gap-2 text-[13px]">{r.position ? <Medal className={cn('size-4', r.position === 1 ? 'text-amber-500' : r.position === 2 ? 'text-slate-400' : 'text-orange-600')} /> : <Trophy className="size-4 text-muted-foreground" />}<span className="min-w-0 flex-1 truncate">{r.name}</span><span className="text-xs text-muted-foreground">{r.award} · {f.date(r.date, { day: 'numeric', month: 'short' })}</span></li>)}</ul>
            </div>
          )}
          {d.house && <p className="text-xs text-muted-foreground">{d.house} house · {d.housePoints} house points</p>}
        </div>
      )}
    </Card>
  )
}
