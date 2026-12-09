import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { BookOpen, CalendarClock, ClipboardCheck, GraduationCap, PencilLine, Star } from 'lucide-react'
import { api } from '@/lib/api'
import type { ClassSummary, LmsClasses } from '@/lib/apiTypes'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import { Badge, Card, EmptyState, PageHeader, SectionHeading, Skeleton } from '@/components/ui'
import { CountUp, Ring, stagger } from '@/components/motion'
import { LearnerFace } from '@/components/ChildSwitcher'

const KID = ['bg-brand', 'bg-coral', 'bg-[#7b6cf0]', 'bg-[#4f8bf0]', 'bg-[#e7739b]', 'bg-lilac']
const EMOJI: [RegExp, string][] = [[/math|number/i, '🔢'], [/english|story/i, '📖'], [/hindi|sanskrit/i, '🪔'], [/social/i, '🌍'], [/evs|science|world/i, '🔬'], [/computer/i, '💻']]

export default function LearnPage() {
  const { user } = useMe()
  const f = useFormat()
  const { data, isLoading } = useQuery({ queryKey: ['lms-classes'], queryFn: () => api.get<LmsClasses>('/lms/classes') })
  const teacher = data?.role === 'TEACHER'

  if (isLoading || !data) return <Skeleton className="h-96" />
  if (data.kidMode) {
    const classes = data.groups[0]?.classes ?? []
    return (
      <div className="kids-font">
        <PageHeader title="My lessons" description="Tap a subject to learn and earn stars!" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          {classes.map((c, i) => (
            <Link key={c.courseId} to={`/learn/${c.sectionId}/${c.courseId}`} className={cn('anim-pop group rounded-3xl p-5 text-white shadow-card transition hover:-translate-y-1', KID[i % KID.length])} style={stagger(i)}>
              <p className="text-5xl transition-transform group-hover:scale-110 group-hover:rotate-6">{EMOJI.find(([re]) => re.test(c.courseName))?.[1] ?? '📚'}</p>
              <p className="mt-3 text-xl font-bold">{c.courseName}</p>
              <p className="mt-1 flex items-center gap-1 text-lg">{Array.from({ length: c.lessons }).map((_, k) => <Star key={k} className={cn('size-5', k < c.completed ? 'fill-white' : 'opacity-50')} />)}</p>
              {c.todo > 0 && <p className="mt-2 inline-block rounded-full bg-white/25 px-3 py-1 text-sm font-semibold">{c.todo} to do ✏️</p>}
            </Link>
          ))}
        </div>
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title={teacher ? (user.role === 'INST_ADMIN' ? 'Learning — all classes' : 'My classes') : 'Learn'}
        description={teacher ? 'Lessons, assignments, quizzes and live classes for each class you teach' : 'Your courses, lessons and coursework'}
      />
      {data.groups.map((g) => (
        <section key={g.learnerId ?? 'all'} className="mb-8">
          {g.learnerName && data.groups.length > 1 && <SectionHeading><span className="flex items-center gap-2"><LearnerFace name={g.learnerName} className="size-7" />{g.learnerName}</span></SectionHeading>}
          {!g.classes.length ? <Card><EmptyState icon={<GraduationCap />} title="No classes yet" /></Card> : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {g.classes.map((c, i) => <ClassCard key={`${c.sectionId}${c.courseId}`} c={c} teacher={teacher} fmt={f} i={i} />)}
            </div>
          )}
        </section>
      ))}
    </>
  )
}

function ClassCard({ c, teacher, fmt, i }: { c: ClassSummary; teacher: boolean; fmt: ReturnType<typeof useFormat>; i: number }) {
  const pct = c.lessons ? Math.round((c.completed / c.lessons) * 100) : 0
  const tone = pct === 100 ? 'var(--success)' : 'var(--brand)'
  return (
    <Link to={`/learn/${c.sectionId}/${c.courseId}`} className="anim-rise block" style={stagger(i)}>
      <Card className="lift group flex h-full flex-col overflow-hidden">
        <div className="flex items-start gap-3 p-4">
          <span className="hover-wiggle grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-2xl">{EMOJI.find(([re]) => re.test(c.courseName))?.[1] ?? '📚'}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{c.courseName}</p>
            <p className="truncate text-xs text-muted-foreground">{teacher ? c.sectionName : c.teacherName} · {c.courseCode}</p>
          </div>
          {!teacher && <Ring pct={pct} color={tone}><CountUp value={pct} /></Ring>}
        </div>
        <div className="grid grid-cols-3 gap-2 px-4 text-center">
          <span className="rounded-xl bg-muted/50 py-1.5"><BookOpen className="mx-auto size-3.5 text-brand" /><span className="block text-sm font-semibold tabular-nums">{c.lessons}</span><span className="text-[10px] text-muted-foreground">lesson{c.lessons === 1 ? '' : 's'}</span></span>
          <span className="rounded-xl bg-muted/50 py-1.5"><ClipboardCheck className="mx-auto size-3.5 text-coral" /><span className="block text-sm font-semibold tabular-nums">{c.assignments}</span><span className="text-[10px] text-muted-foreground">assignments</span></span>
          <span className="rounded-xl bg-muted/50 py-1.5"><Star className="mx-auto size-3.5 text-warning" /><span className="block text-sm font-semibold tabular-nums">{c.quizzes}</span><span className="text-[10px] text-muted-foreground">quizzes</span></span>
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-2 px-4 pb-4 pt-3">
          {teacher ? (c.toGrade > 0 && <Badge variant="warning"><PencilLine className="size-3" />{c.toGrade} to grade</Badge>) : c.todo > 0 ? <span className="flex items-center gap-1 rounded-full bg-coral-soft px-2.5 py-1 text-[11px] font-semibold text-coral"><PencilLine className="size-3" />{c.todo} to do</span> : pct === 100 ? <span className="rounded-full bg-success/12 px-2.5 py-1 text-[11px] font-semibold text-success">All caught up 🎉</span> : null}
          {c.nextLive && <span className="flex items-center gap-1 rounded-full bg-info/10 px-2.5 py-1 text-[11px] font-medium text-info"><span className="size-1.5 animate-pulse rounded-full bg-info" /><CalendarClock className="size-3" />Live {fmt.date(c.nextLive.startsAt, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</span>}
          <span className="ms-auto text-xs font-medium text-brand opacity-0 transition-opacity group-hover:opacity-100">Open →</span>
        </div>
      </Card>
    </Link>
  )
}
