import { useQuery } from '@tanstack/react-query'
import { CalendarCheck, Lightbulb, NotebookPen, PartyPopper, Trophy, TriangleAlert } from 'lucide-react'
import { api } from '@/lib/api'
import { Card, Skeleton } from '@/components/ui'
import { CountUp, stagger } from '@/components/motion'
import { cn } from '@/lib/utils'

export type Digest = {
  week: string; learner: string; attendance: { present: number; days: number }; homework: { set: number; signed: number; subjects: string[] }
  tests: { subject: string; name: string; pct: number }[]; focus: { subject: string; topic: string; tip: string }[]
  activities: { name: string; attended: number; sessions: number }[]; praise: string[]; warnings: string[]
}
export const useDigest = (learnerId: string) => useQuery({ queryKey: ['digest', learnerId], queryFn: () => api.get<Digest>(`/digest/${learnerId}`) })

const tone = (p: number) => (p >= 75 ? 'bg-success' : p >= 50 ? 'bg-warning' : 'bg-danger')

/** The last seven days in one card: what a parent would get as the weekly summary. */
export function WeekCard({ learnerId }: { learnerId: string }) {
  const q = useDigest(learnerId)
  const d = q.data
  const Note = ({ icon, cls, children, i }: { icon: React.ReactNode; cls: string; children: React.ReactNode; i: number }) => (
    <li className={cn('anim-rise flex gap-2.5 rounded-2xl p-2.5 text-[13px]', cls)} style={stagger(i)}><span className="mt-0.5 shrink-0 [&_svg]:size-4">{icon}</span><span className="min-w-0 flex-1">{children}</span></li>
  )
  return (
    <Card className="anim-rise p-4" style={stagger(3)}>
      <p className="mb-3 text-sm font-semibold">This week</p>
      {!d ? <Skeleton className="h-40" /> : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-brand-soft p-3">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><CalendarCheck className="size-3.5 text-brand" />At school</p>
              <p className="mt-1 text-lg font-semibold tabular-nums">{d.attendance.days ? <><CountUp value={d.attendance.present} /><span className="text-xs font-normal text-muted-foreground"> of {d.attendance.days} days</span></> : '—'}</p>
            </div>
            <div className="rounded-2xl bg-lilac/60 p-3" title={d.homework.subjects.join(', ')}>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><NotebookPen className="size-3.5 text-brand" />Homework</p>
              <p className="mt-1 text-lg font-semibold tabular-nums">{d.homework.set ? <><CountUp value={d.homework.set} /><span className="text-xs font-normal text-muted-foreground"> set · {d.homework.signed} signed</span></> : '—'}</p>
            </div>
          </div>
          {d.tests.length > 0 && (
            <ul className="space-y-2">{d.tests.map((t, i) => (
              <li key={t.subject + t.name} className="text-[13px]">
                <div className="flex items-baseline justify-between gap-2"><span className="truncate"><b className="font-medium">{t.subject}</b> <span className="text-xs text-muted-foreground">· {t.name}</span></span><span className="font-semibold tabular-nums">{Math.round(t.pct)}%</span></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className={cn('anim-fill h-full rounded-full', tone(t.pct))} style={{ width: `${t.pct}%`, ...stagger(i) }} /></div>
              </li>))}
            </ul>
          )}
          <ul className="space-y-2">
            {d.activities.map((a, i) => <Note key={a.name} i={i} icon={<Trophy className="text-warning" />} cls="bg-muted/50">{a.name}: attended {a.attended} of {a.sessions}</Note>)}
            {d.praise.map((p, i) => <Note key={p} i={i} icon={<PartyPopper className="text-success" />} cls="bg-success/8">{p}</Note>)}
            {d.focus.map((f, i) => <Note key={f.topic} i={i} icon={<Lightbulb className="text-coral" />} cls="bg-coral-soft">Focus on <b>{f.topic}</b> ({f.subject}): {f.tip}</Note>)}
            {d.warnings.map((w, i) => <Note key={w} i={i} icon={<TriangleAlert className="text-warning" />} cls="bg-warning/10">{w}</Note>)}
          </ul>
        </div>
      )}
    </Card>
  )
}
