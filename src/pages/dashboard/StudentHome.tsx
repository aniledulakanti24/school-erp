import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle, Award, BadgeCheck, BarChart3, BookOpen, CalendarCheck, CalendarDays, ClipboardCheck, FlaskConical, IdCard, Library, ListChecks,
  Mail, Megaphone, MessageSquare, NotebookPen, PlayCircle, Printer, Video, Wallet, Target,
} from 'lucide-react'
import { api } from '@/lib/api'
import type { DashboardExtrasLearner, LearnerSummary, LmsSummary, ThreadRow } from '@/lib/apiTypes'
import { STAGE_LABEL } from '@/lib/apiTypes'
import { useFormat, useMe } from '@/lib/session'
import { Button, PageHeader, Progress, Skeleton, StatCard } from '@/components/ui'
import { TrendChart } from '@/components/charts'
import { AttendanceStrip } from '@/components/learner-widgets'
import { ListRow, WidgetBoard, WidgetCard, WidgetEmpty, type WidgetDef } from '@/components/WidgetBoard'
import { useExtras } from './Extras'
import { AttentionWidget, InboxWidget, NoticesWidget, PeriodPicker, UpcomingWidget, SubjectMarksWidget, FocusWidget, useLearnerProgress } from './widgets'
import { HomeAside, HomeLayout, WelcomeBanner } from '@/components/HomeLayout'
import { StudentSnapshot } from './StudentSnapshot'
import { StudentClasses, StudentKpi, StudentResultsKpi, StudentTodo } from './StudentWidgets'
import { HomeBusCard, StudentShortcuts } from '@/components/QuickActions'

const SECTIONS = [{ id: 'glance', label: 'At a glance' }, { id: 'today', label: 'My day' }, { id: 'learning', label: 'Learning and progress' }, { id: 'school', label: 'School and records' }]
type Lms = Extract<LmsSummary, { kind: 'learner' }>['children'][number]

/** Learner home (older students), CRM style with a customisable widget dashboard. */
export function StudentHome({ d }: { d: LearnerSummary }) {
  const { user } = useMe()
  const [days, setDays] = useState(30)
  const widgets = useMemo(() => studentWidgets(d, days), [d, days])
  const lp = useLearnerProgress(d.learner.id)
  const mastery = useQuery({ queryKey: ['mastery', d.learner.id], queryFn: () => api.get<{ areas?: { label: string; value: number | null }[] }>(`/mastery/${d.learner.id}`) })
  const areas = (mastery.data?.areas ?? []).map((a) => ({ label: a.label, pct: a.value }))
  const defaults = ['k-att', 'k-due', 'k-fees', 'results', 'todo', 'classes', 'next', 'trend', ...(d.research ? ['research'] : []), 'notices', 'upcoming']
  return (
    <>
      <HomeLayout aside={<HomeAside name={`${d.learner.firstName} ${d.learner.lastName}`} role={`${d.learner.sectionName} · student`} photo={d.learner.photo} progressTitle="My 360° growth" progress={areas.length ? areas : lp.progress} />}>
      <div className="hidden sm:block"><PageHeader title="Dashboard" description={`${d.learner.programName} · ${d.learner.sectionName}`} /></div>
      <WelcomeBanner kind="student" title={<><span>Welcome back</span>, {d.learner.firstName}!</>} message={lp.assessed ? <>You’re strong in <b>{lp.strong} of {lp.assessed}</b> topics so far.{lp.focus ? <> Keep it up and practise <b>{lp.focus}</b> next.</> : ' Keep it up!'}</> : <>Your attendance is <b>{d.attendance.pct ?? '—'}%</b> this term. Keep it up!</>} />
      <HomeBusCard learnerId={d.learner.id} />
      <StudentShortcuts />
      <WidgetBoard storageKey={`unifiedtree-erp-board-${user.id}`} sections={SECTIONS} widgets={widgets} defaults={defaults} insert={{ after: 'glance', node: <StudentSnapshot learnerId={d.learner.id} /> }}
        toolbar={<>
          <PeriodPicker days={days} onChange={setDays} />
          <Link to="/learn" className="hidden sm:block"><Button variant="outline"><BookOpen />My courses</Button></Link>
          <Link to="/results" className="hidden sm:block"><Button variant="outline"><Award />Results</Button></Link>
          <Button variant="outline" onClick={() => window.print()}><Printer />Print or PDF</Button>
        </>} />
      </HomeLayout>
    </>
  )
}

function weekly(d: LearnerSummary) {
  const r = d.attendance.recent; const w: number[] = []
  for (let end = r.length; end - 5 >= 0; end -= 5) { const c = r.slice(end - 5, end); w.unshift(Math.round((c.filter((x) => x.status === 'P' || x.status === 'L').length / c.length) * 100)) }
  return w
}

function studentWidgets(d: LearnerSummary, days: number): WidgetDef[] {
  const kpi = (id: 'att' | 'due' | 'fees', title: string, icon: React.ReactNode, i: number): WidgetDef => ({ id: `k-${id}`, title, section: 'glance', kind: 'Number', icon, size: 's', render: () => <StudentKpi id={id} days={days} fallback={title} i={i} /> })
  const r = d.research
  return [
    kpi('att', 'My attendance', <ClipboardCheck />, 0), kpi('due', 'Due this week', <NotebookPen />, 1), kpi('fees', 'Fees due', <Wallet />, 2),
    { id: 'results', title: 'Latest results', section: 'glance', kind: 'Number', icon: <Award />, size: 's', render: () => <StudentResultsKpi learnerId={d.learner.id} i={3} /> },
    { id: 'library', title: 'Library books', section: 'glance', kind: 'Number', icon: <Library />, size: 's', render: () => <ExtraKpi id={d.learner.id} pick="library" /> },
    { id: 'lessons', title: 'Lessons completed', section: 'glance', kind: 'Number', icon: <BookOpen />, size: 's', render: () => <LmsKpi id={d.learner.id} /> },
    { id: 'messages', title: 'Unread messages', section: 'glance', kind: 'Number', icon: <Mail />, size: 's', render: () => <MessagesKpi /> },
    { id: 'todo', title: 'What to do first', section: 'today', kind: 'List', icon: <ListChecks />, size: 'm', render: () => <StudentTodo days={days} /> },
    { id: 'classes', title: 'Today’s classes', section: 'today', kind: 'List', icon: <CalendarDays />, size: 'm', render: () => <StudentClasses classes={d.today} /> },
    { id: 'next', title: 'Next in learning', section: 'learning', kind: 'List', icon: <PlayCircle />, size: 'm', render: () => <NextWidget id={d.learner.id} /> },
    { id: 'attention', title: 'Needs attention', section: 'today', kind: 'List', icon: <AlertTriangle />, size: 'm', render: () => <AttentionWidget days={days} /> },
    { id: 'focus', title: 'Where to improve', section: 'learning', kind: 'List', icon: <Target />, size: 'm', render: () => <FocusWidget learnerId={d.learner.id} /> },
    { id: 'subjects', title: 'Marks by subject', section: 'learning', kind: 'Chart', icon: <BarChart3 />, size: 'm', render: () => <SubjectMarksWidget learnerId={d.learner.id} /> },
    { id: 'trend', title: 'Attendance trend', section: 'learning', kind: 'Chart', icon: <CalendarCheck />, size: 'm', render: () => { const w = weekly(d); return <WidgetCard title="Attendance trend" subtitle={`${d.attendance.pct ?? '—'}% overall · week by week`}>{w.length < 2 ? <WidgetEmpty icon={<CalendarCheck />} text="Not enough days yet." /> : <TrendChart data={w.map((v, i) => ({ label: `Week ${i + 1}`, value: v }))} />}</WidgetCard> } },
    { id: 'strip', title: 'Recent attendance', section: 'learning', kind: 'Chart', icon: <ClipboardCheck />, size: 'm', render: () => <WidgetCard title="Recent attendance" subtitle={d.attendance.pct !== null && d.attendance.pct < 75 ? 'Below the 75% minimum for exams' : 'Last school days'}><AttendanceStrip recent={d.attendance.recent.slice(-14)} /></WidgetCard> },
    ...(r ? [{ id: 'research', title: 'My research', section: 'learning', kind: 'List' as const, icon: <FlaskConical />, size: 'm' as const, render: () => <WidgetCard title="My research" subtitle={`${STAGE_LABEL[r.stage]} · ${r.topic}`} to="/research"><Progress value={(r.milestones.filter((m) => m.done).length / r.milestones.length) * 100} className="mb-2" /><div className="divide-y divide-border">{r.milestones.filter((m) => !m.done).slice(0, 4).map((m) => <ListRow key={m.label} icon={<FlaskConical />} title={m.label} sub={`Due ${m.due}`} />)}</div></WidgetCard> }] : []),
    { id: 'notices', title: 'Notices', section: 'school', kind: 'List', icon: <Megaphone />, size: 'm', render: () => <NoticesWidget /> },
    { id: 'upcoming', title: 'Coming up', section: 'school', kind: 'List', icon: <CalendarDays />, size: 'm', render: () => <UpcomingWidget /> },
    { id: 'inbox', title: 'Messages', section: 'school', kind: 'List', icon: <MessageSquare />, size: 'm', render: () => <InboxWidget /> },
    { id: 'ids', title: 'My IDs and credentials', section: 'school', kind: 'List', icon: <IdCard />, size: 'm', render: () => <WidgetCard title="My IDs and credentials" to="/wallet"><div className="divide-y divide-border">
      <ListRow icon={<IdCard />} title="APAAR ID" sub={d.learner.apaarId ?? 'Not applicable'} />
      <ListRow icon={<IdCard />} title="ABC ID (Academic Bank of Credits)" sub={d.learner.abcId ?? 'Not applicable'} />
      <ListRow icon={<BadgeCheck />} title="Verifiable credentials" sub="Certificates, badges and transcripts" to="/wallet" />
    </div></WidgetCard> },
  ]
}

function ExtraKpi({ id, pick }: { id: string; pick: 'results' | 'library' }) {
  const f = useFormat()
  const q = useExtras()
  const c = (q.data as DashboardExtrasLearner | undefined)?.children?.find((x) => x.learnerId === id)
  if (!q.data) return <Skeleton className="h-36" />
  if (pick === 'results') return <StatCard label="Latest results" value={c?.overall == null ? '—' : `${c.overall}%`} icon={<Award />} hint={c?.overallGrade ? `${c.gpaLabel ?? 'Grade'} ${c.gpa ?? c.overallGrade}${c.rank ? ` · rank ${c.rank}/${c.classSize}` : ''}` : 'No results yet'} to="/results" tone="info" />
  return <StatCard label="Library books" value={c?.loans.length ?? 0} icon={<Library />} hint={c?.loans[0] ? `${c.loans[0].bookTitle} · due ${f.date(c.loans[0].dueOn, { day: 'numeric', month: 'short' })}` : 'None borrowed'} to="/library" />
}
function useLmsKid(id: string) { const q = useQuery({ queryKey: ['lms-summary'], queryFn: () => api.get<LmsSummary>('/lms/summary') }); return q.data?.kind === 'learner' ? q.data.children.find((c) => c.learnerId === id) : undefined }
function LmsKpi({ id }: { id: string }) { const l: Lms | undefined = useLmsKid(id); return <StatCard label="Lessons completed" value={l ? `${l.completed}/${l.lessons}` : '—'} icon={<BookOpen />} hint={l?.todo ? `${l.todo} things to do` : 'All caught up'} to="/learn" /> }
function MessagesKpi() {
  const q = useQuery({ queryKey: ['messages'], queryFn: () => api.get<ThreadRow[]>('/messages') })
  const unread = (q.data ?? []).reduce((a, t) => a + t.unread, 0)
  return <StatCard label="Unread messages" value={unread} icon={<Mail />} hint={`${q.data?.length ?? 0} conversations`} to="/communication?tab=messages" tone={unread ? 'info' : 'brand'} />
}
function NextWidget({ id }: { id: string }) {
  const f = useFormat()
  const l = useLmsKid(id)
  return <WidgetCard title="Next in learning" to="/learn">
    {!l?.nextLesson && !l?.nextLive ? <WidgetEmpty icon={<PlayCircle />} text="All lessons done." /> : <div className="divide-y divide-border">
      {l?.nextLesson && <ListRow icon={<PlayCircle />} title={l.nextLesson.title} sub={l.nextLesson.courseName} to={`/learn/${l.nextLesson.sectionId}/${l.nextLesson.courseId}?lesson=${l.nextLesson.id}`} />}
      {l?.nextLive && <ListRow icon={<Video />} tone="info" title={l.nextLive.title} sub={f.date(l.nextLive.startsAt, { weekday: 'long', hour: 'numeric', minute: '2-digit' })} to={`/live/${l.nextLive.id}`} />}
    </div>}
  </WidgetCard>
}
