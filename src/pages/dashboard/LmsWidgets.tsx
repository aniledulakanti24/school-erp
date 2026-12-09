import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { PlayCircle, Video } from 'lucide-react'
import { api } from '@/lib/api'
import type { LmsSummary } from '@/lib/apiTypes'
import { useFormat } from '@/lib/session'
import { Button, Card, FactGrid, Progress } from '@/components/ui'

const useLms = () => useQuery({ queryKey: ['lms-summary'], queryFn: () => api.get<LmsSummary>('/lms/summary') })

export function TeacherLms({ showRisk }: { showRisk?: boolean }) {
  const { data } = useLms()
  const f = useFormat()
  if (!data || data.kind !== 'teacher') return null
  return (
    <section aria-label="Teaching and learning" className="mb-6">
      <h2 className="mb-2 text-sm font-semibold">Teaching &amp; learning</h2>
      <FactGrid items={[
        { label: 'Submissions to grade', value: data.toGrade, hint: 'AI drafts the scores', to: '/learn' },
        { label: 'Coursework submitted', value: data.submissionRate === null ? '—' : data.submissionRate + '%', hint: data.lessons + ' lessons published', to: '/learn' },
        { label: 'Quiz average', value: data.quizAvg === null ? '—' : data.quizAvg + '%', hint: data.nextLive ? 'Next live: ' + f.date(data.nextLive.startsAt, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : 'No live class scheduled', to: '/learn' },
        showRisk ? { label: 'At-risk learners', value: data.highRisk + ' high', hint: data.mediumRisk + ' medium risk', to: '/insights' } : { label: 'At-risk learners', value: 'View', hint: 'In your classes', to: '/insights' },
      ]} />
    </section>
  )
}

export function LearnerLms({ kid }: { kid?: boolean }) {
  const { data } = useLms()
  const f = useFormat()
  if (!data || data.kind !== 'learner') return null
  if (kid) {
    const c = data.children[0]
    if (!c) return null
    return (
      <Link to={c.nextLesson ? `/learn/${c.nextLesson.sectionId}/${c.nextLesson.courseId}?lesson=${c.nextLesson.id}` : '/learn'} className="block rounded-3xl bg-gradient-to-r from-violet-500 to-fuchsia-500 p-6 text-white shadow-lg">
        <p className="text-2xl font-bold">📚 Keep learning!</p>
        <p className="mt-1 text-lg">{c.nextLesson ? `Next: ${c.nextLesson.title}` : 'You finished all your lessons!'} · ⭐ {c.completed}/{c.lessons}</p>
        {c.todo > 0 && <p className="mt-2 inline-block rounded-full bg-white/25 px-3 py-1 font-semibold">{c.todo} things to do ✏️</p>}
      </Link>
    )
  }
  return (
    <div className="mt-4 grid gap-4 md:grid-cols-2">
      {data.children.map((c) => (
        <Card key={c.learnerId} className="flex flex-col gap-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold">{data.children.length > 1 ? `${c.name.split(' ')[0]} · learning` : 'Continue learning'}</p>
            {c.todo > 0 && <Link to="/learn" className="text-sm font-medium text-warning hover:underline">{c.todo} to do</Link>}
          </div>
          <div className="flex items-center gap-2">
            <Progress value={c.lessons ? (c.completed / c.lessons) * 100 : 0} className="flex-1" />
            <span className="text-xs tabular-nums text-muted-foreground">{c.completed}/{c.lessons} lessons</span>
          </div>
          {c.nextLesson && (
            <Link to={`/learn/${c.nextLesson.sectionId}/${c.nextLesson.courseId}?lesson=${c.nextLesson.id}`} className="block max-w-full">
              <Button variant="soft" size="sm" className="max-w-full"><PlayCircle /><span className="truncate">{c.nextLesson.courseName}: {c.nextLesson.title}</span></Button>
            </Link>
          )}
          {c.nextLive && <p className="flex items-center gap-1.5 text-xs text-info"><Video className="size-3.5" />Live class {f.date(c.nextLive.startsAt, { weekday: 'long', hour: 'numeric', minute: '2-digit' })} — {c.nextLive.title}</p>}
        </Card>
      ))}
    </div>
  )
}
