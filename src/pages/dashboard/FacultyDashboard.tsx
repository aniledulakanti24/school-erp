import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle, BarChart3, BookOpen, BrainCircuit, CalendarDays, CheckCircle2, ClipboardCheck, Clock, FlaskConical, GraduationCap, Layers, ListChecks,
  Megaphone, MessageSquare, NotebookPen, PencilLine, Printer, Users,
} from 'lucide-react'
import { api } from '@/lib/api'
import type { DashboardExtrasFaculty, FacultyDashboard, LmsSummary } from '@/lib/apiTypes'
import { STAGE_LABEL } from '@/lib/apiTypes'
import { useMe } from '@/lib/session'
import { firstName } from '@/lib/utils'
import { Badge, Button, PageHeader, Skeleton, StatCard } from '@/components/ui'
import { LearnerFace } from '@/components/ChildSwitcher'
import { TodayClasses } from '@/components/learner-widgets'
import { ListRow, WidgetBoard, WidgetCard, WidgetEmpty, type WidgetDef } from '@/components/WidgetBoard'
import { useExtras } from './Extras'
import { AttentionWidget, BriefKpi, InboxWidget, NoticesWidget, PeriodPicker, TodoWidget, UpcomingWidget, useMarksProgress } from './widgets'
import { HomeAside, HomeLayout, WelcomeBanner } from '@/components/HomeLayout'
import { HomeBusCard, TeacherShortcuts } from '@/components/QuickActions'

const SECTIONS = [{ id: 'glance', label: 'At a glance' }, { id: 'today', label: 'My day' }, { id: 'classes', label: 'My classes' }, { id: 'comms', label: 'School and communication' }]
const DEFAULTS = ['k-today', 'k-att', 'k-grade', 'k-hw', 'todo', 'classes', 'attention', 'classTeacher', 'marks', 'lowAtt', 'load', 'sections', 'learners', 'toGrade', 'notices', 'upcoming']

/** Teacher’s day, CRM style: period picker, quick actions and a customisable widget dashboard. */
export default function FacultyDashboardView({ d }: { d: FacultyDashboard }) {
  const { t } = useTranslation()
  const { user } = useMe()
  const [days, setDays] = useState(30)
  const hour = new Date().getHours()
  const widgets = useMemo(() => facultyWidgets(d, days, t), [d, days, t])
  const marks = useMarksProgress()
  return (
    <>
      <HomeLayout aside={<HomeAside name={user.name} role={user.title} progressTitle="My week" progress={[
        ...(d.classTeacherOf.length ? [{ label: 'My registers today', sub: d.classTeacherOf.map((c) => c.name).join(', '), pct: (d.classTeacherOf.filter((c) => c.markedToday).length / d.classTeacherOf.length) * 100 }] : []),
        { label: 'Marks entered', sub: 'my open tests', pct: marks },
        { label: 'Teaching load', sub: `${d.weeklyLoad} of 36 periods`, pct: (d.weeklyLoad / 36) * 100, tag: String(d.weeklyLoad) },
      ]} />}>
      <div className="hidden sm:block"><PageHeader title="Dashboard" description={user.title} /></div>
      <WelcomeBanner kind="teacher" title={<><span>{hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"}</span>, {firstName(user.name)}!</>} message={<>You have <b>{d.classes.length} classes</b> today{d.classTeacherOf.some((c) => !c.markedToday) ? <> and your class register is waiting</> : ''}. {d.lowAttendance.length ? <><b>{d.lowAttendance.length}</b> learners need attention for attendance.</> : 'Everyone in your classes is on track.'}</>} />
      <TeacherShortcuts />
      <HomeBusCard fleet />
      <WidgetBoard storageKey={`unifiedtree-erp-board-${user.id}`} sections={SECTIONS} widgets={widgets} defaults={DEFAULTS}
        toolbar={<>
          <PeriodPicker days={days} onChange={setDays} />
          <Link to="/attendance" className="hidden sm:block"><Button variant="outline"><ClipboardCheck />{t('att.mark')}</Button></Link>
          <Link to="/diary" className="hidden sm:block"><Button variant="outline"><NotebookPen />Set homework</Button></Link>
          <Button variant="outline" onClick={() => window.print()}><Printer />Print or PDF</Button>
        </>} />
      </HomeLayout>
    </>
  )
}

function facultyWidgets(d: FacultyDashboard, days: number, t: (k: string) => string): WidgetDef[] {
  const kpi = (id: string, title: string, icon: React.ReactNode): WidgetDef => ({ id: `k-${id}`, title, section: 'glance', kind: 'Number', icon, size: 's', render: () => <BriefKpi id={id} days={days} icon={icon} fallback={title} /> })
  return [
    kpi('today', 'Classes today', <CalendarDays />), kpi('att', 'My learners’ attendance', <ClipboardCheck />), kpi('grade', 'To grade', <PencilLine />), kpi('hw', 'Homework set today', <NotebookPen />),
    { id: 'load', title: 'Weekly teaching load', section: 'glance', kind: 'Number', icon: <Clock />, size: 's', render: () => <StatCard label="Weekly teaching load" value={`${d.weeklyLoad}`} icon={<Clock />} hint="periods a week" to="/timetable" /> },
    { id: 'sections', title: 'Sections taught', section: 'glance', kind: 'Number', icon: <Layers />, size: 's', render: () => <StatCard label={t('dash.sections')} value={d.sectionsTaught} icon={<Layers />} hint="classes you teach" to="/learn" tone="info" /> },
    { id: 'learners', title: 'Learners taught', section: 'glance', kind: 'Number', icon: <Users />, size: 's', render: () => <StatCard label={t('nav.learners')} value={d.learnersTaught} icon={<Users />} hint="across your classes" to="/learners" /> },
    { id: 'toGrade', title: 'Submissions to grade', section: 'glance', kind: 'Number', icon: <PencilLine />, size: 's', render: () => <LmsKpi pick="toGrade" /> },
    { id: 'quiz', title: 'Quiz average', section: 'glance', kind: 'Number', icon: <BarChart3 />, size: 's', render: () => <LmsKpi pick="quiz" /> },
    { id: 'todo', title: 'What to do first', section: 'today', kind: 'List', icon: <ListChecks />, size: 'm', render: () => <TodoWidget days={days} /> },
    { id: 'classes', title: 'Today’s classes', section: 'today', kind: 'List', icon: <CalendarDays />, size: 'm', render: () => <WidgetCard title={t('dash.todaysClasses')} to="/timetable"><TodayClasses classes={d.classes} show="section" /></WidgetCard> },
    { id: 'attention', title: 'Needs attention', section: 'today', kind: 'List', icon: <AlertTriangle />, size: 'm', render: () => <AttentionWidget days={days} /> },
    { id: 'classTeacher', title: 'My class registers', section: 'today', kind: 'List', icon: <ClipboardCheck />, size: 'm', render: () => <WidgetCard title="My class registers" subtitle="Class teacher / coordinator">
      {!d.classTeacherOf.length ? <WidgetEmpty icon={<ClipboardCheck />} text="You aren’t a class teacher." /> : <div className="divide-y divide-border">{d.classTeacherOf.map((s) => (
        <div key={s.id} className="flex items-center gap-3 py-2"><span className="flex size-8 items-center justify-center rounded-lg bg-brand-soft text-brand"><ClipboardCheck className="size-4" /></span><span className="flex-1"><span className="block text-[13px] font-medium">{s.name}</span><span className="text-xs text-muted-foreground">{s.room}</span></span>
          {s.markedToday ? <Badge variant="success"><CheckCircle2 className="size-3" />{t('att.marked')}</Badge> : <Link to={`/attendance?section=${s.id}`}><Button size="sm">{t('att.mark')}</Button></Link>}</div>))}</div>}
    </WidgetCard> },
    { id: 'marks', title: 'Marks to enter', section: 'classes', kind: 'List', icon: <PencilLine />, size: 'm', render: () => <MarksWidget /> },
    { id: 'lowAtt', title: 'Low attendance in my classes', section: 'classes', kind: 'List', icon: <AlertTriangle />, size: 'm', render: () => <WidgetCard title="Low attendance in my classes" subtitle="Below 75%" to="/insights">
      {!d.lowAttendance.length ? <WidgetEmpty icon={<GraduationCap />} text="Everyone is on track." /> : <div className="divide-y divide-border">{d.lowAttendance.slice(0, 6).map((l) => (
        <Link key={l.id} to={`/learners/${l.id}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted/60"><LearnerFace name={`${l.firstName} ${l.lastName}`} photo={l.photo} /><span className="min-w-0 flex-1 truncate text-[13px]">{l.firstName} {l.lastName} <span className="text-muted-foreground">· {l.sectionName}</span></span><Badge variant="danger">{l.attendancePct}%</Badge></Link>))}</div>}
    </WidgetCard> },
    { id: 'risk', title: 'At-risk learners (AI)', section: 'classes', kind: 'Number', icon: <BrainCircuit />, size: 's', render: () => <LmsKpi pick="risk" /> },
    { id: 'lessons', title: 'Lessons published', section: 'classes', kind: 'Number', icon: <BookOpen />, size: 's', render: () => <LmsKpi pick="submitted" /> },
    ...(d.scholars.length ? [{ id: 'scholars', title: 'Doctoral scholars', section: 'classes', kind: 'List' as const, icon: <FlaskConical />, size: 'm' as const, render: () => <WidgetCard title="Doctoral scholars I supervise" to="/research"><div className="divide-y divide-border">{d.scholars.map((r) => <ListRow key={r.learnerId} icon={<FlaskConical />} title={`${r.learner?.firstName ?? ''} ${r.learner?.lastName ?? ''}`} sub={`${STAGE_LABEL[r.stage]} · ${r.milestones.filter((m) => m.done).length}/${r.milestones.length} milestones`} to="/research" />)}</div></WidgetCard> }] : []),
    { id: 'notices', title: 'Notices', section: 'comms', kind: 'List', icon: <Megaphone />, size: 'm', render: () => <NoticesWidget /> },
    { id: 'upcoming', title: 'Coming up', section: 'comms', kind: 'List', icon: <CalendarDays />, size: 'm', render: () => <UpcomingWidget /> },
    { id: 'inbox', title: 'Messages', section: 'comms', kind: 'List', icon: <MessageSquare />, size: 'm', render: () => <InboxWidget /> },
  ]
}

function MarksWidget() {
  const q = useExtras()
  const d = q.data as DashboardExtrasFaculty | undefined
  if (!d) return <Skeleton className="h-40" />
  return <WidgetCard title="Marks to enter" subtitle="Open mark sheets" to="/exams">
    {!d.pendingMarks?.length ? <WidgetEmpty icon={<CheckCircle2 />} text="You’re all caught up." /> : <div className="divide-y divide-border">{d.pendingMarks.slice(0, 6).map((p) => <ListRow key={`${p.assessmentId}${p.sectionId}${p.courseId}`} icon={<PencilLine />} tone="warning" title={p.courseName} sub={`${p.sectionName} · ${p.assessmentName}`} to={`/exams?a=${p.assessmentId}&section=${p.sectionId}&course=${p.courseId}`} />)}</div>}
  </WidgetCard>
}

function LmsKpi({ pick }: { pick: 'toGrade' | 'submitted' | 'quiz' | 'risk' }) {
  const q = useQuery({ queryKey: ['lms-summary'], queryFn: () => api.get<LmsSummary>('/lms/summary') })
  const d = q.data?.kind === 'teacher' ? q.data : null
  if (!d) return <Skeleton className="h-36" />
  if (pick === 'toGrade') return <StatCard label="Submissions to grade" value={d.toGrade} icon={<PencilLine />} hint="AI drafts the scores" to="/learn" tone="warning" />
  if (pick === 'submitted') return <StatCard label="Lessons published" value={d.lessons} icon={<BookOpen />} hint={d.submissionRate === null ? '' : `${d.submissionRate}% of coursework submitted`} to="/learn" />
  if (pick === 'quiz') return <StatCard label="Quiz average" value={d.quizAvg === null ? '—' : `${d.quizAvg}%`} icon={<BarChart3 />} hint="Your classes" to="/learn" tone="info" />
  return <StatCard label="At-risk learners" value={d.highRisk} icon={<BrainCircuit />} hint={`${d.mediumRisk} medium risk`} to="/insights" tone="danger" />
}
