import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle, BarChart3, BookOpen, BrainCircuit, CalendarDays, ClipboardCheck, FileSpreadsheet, FlaskConical, GraduationCap, Layers, Library,
  ListChecks, Megaphone, MessageSquare, PencilLine, PieChart, Printer, Rocket, School, ScrollText, Sun, TrendingUp, UserPlus, Users, Wallet,
} from 'lucide-react'
import { api } from '@/lib/api'
import type { AdminDashboard, DashboardExtrasAdmin, LmsSummary } from '@/lib/apiTypes'
import { useFormat, useMe } from '@/lib/session'
import { can, type Perms } from '@/lib/permissions'
import { firstName } from '@/lib/utils'
import { LEVEL_ORDER } from '@/lib/frameworks'
import { Badge, Button, PageHeader, Progress, Skeleton, StatCard } from '@/components/ui'
import { LearnerFace } from '@/components/ChildSwitcher'
import { Donut, HBarChart, TrendChart } from '@/components/charts'
import { ListRow, WidgetBoard, WidgetCard, WidgetEmpty, type WidgetDef } from '@/components/WidgetBoard'
import { useExtras } from './Extras'
import { TodayAtSchool } from './TodayAtSchool'
import { AttentionWidget, AuditWidget, Block, BriefKpi, InboxWidget, NoticesWidget, PeriodPicker, SetupWidget, TodoWidget, UpcomingWidget, useMarksProgress } from './widgets'
import { HomeAside, HomeLayout, WelcomeBanner } from '@/components/HomeLayout'
import { AdminShortcuts } from '@/components/QuickActions'

const SECTIONS = [{ id: 'glance', label: 'At a glance' }, { id: 'today', label: 'Today' }, { id: 'learning', label: 'Teaching and learning' }, { id: 'trends', label: 'Trends' }, { id: 'activity', label: 'Activity and communication' }]
const DEFAULTS = ['k-att', 'k-fees', 'k-apps', 'k-due', 'todo', 'attention', 'today', 'learners', 'staff', 'programmes', 'avgAtt', 'trend', 'marked', 'atRisk', 'byLevel', 'upcoming', 'audit']

/** Institution home, CRM style: period picker, quick actions and a customisable widget dashboard. */
export default function AdminDashboardView({ d }: { d: AdminDashboard }) {
  const { t } = useTranslation()
  const { user, tenant, role } = useMe()
  const perms = role?.perms as Perms | undefined
  const f = useFormat()
  const [days, setDays] = useState(30)
  const hour = new Date().getHours()
  const widgets = useMemo(() => adminWidgets(d, days, t), [d, days, t])
  const marks = useMarksProgress(can(perms, '/exams'))
  return (
    <>
      <HomeLayout aside={<HomeAside name={user.name} role={role?.name ?? user.title} progressTitle="School today" progress={[
        { label: 'Registers marked', sub: `${d.markedToday} of ${d.sectionsTotal} classes`, pct: d.sectionsTotal ? (d.markedToday / d.sectionsTotal) * 100 : null },
        { label: 'Attendance this year', sub: `${d.counts.learners} learners`, pct: d.avgAttendance },
        { label: 'Marks entered', sub: 'open tests', pct: marks },
      ]} />}>
      <div className="hidden sm:block"><PageHeader title="Dashboard" description={`${tenant?.name} · ${f.date(new Date().toISOString(), { weekday: 'long', day: 'numeric', month: 'long' })}`} /></div>
      <WelcomeBanner kind="office" title={<><span>{hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"}</span>, {firstName(user.name)}!</>} message={<>{d.markedToday < d.sectionsTotal ? <><b>{d.sectionsTotal - d.markedToday}</b> class registers are still open today. </> : <>All registers are marked today. </>}Attendance this year is <b>{d.avgAttendance ?? '—'}%</b> across {d.counts.learners} learners.</>} />
      <AdminShortcuts />
      <WidgetBoard storageKey={`unifiedtree-erp-board-${user.id}`} sections={SECTIONS} widgets={widgets} defaults={DEFAULTS}
        toolbar={<>
          <PeriodPicker days={days} onChange={setDays} />
          {can(perms, '/admissions', true) && <Link to="/admissions?new=1" className="hidden sm:block"><Button variant="outline"><UserPlus />New enquiry</Button></Link>}
          {can(perms, '/attendance', true) && <Link to="/attendance"><Button variant="outline"><ClipboardCheck />{t('att.mark')}</Button></Link>}
          <Button variant="outline" className="hidden sm:inline-flex" onClick={() => window.print()}><Printer />Print or PDF</Button>
        </>} />
      </HomeLayout>
    </>
  )
}

function adminWidgets(d: AdminDashboard, days: number, t: (k: string) => string): WidgetDef[] {
  const kpi = (id: string, title: string, icon: React.ReactNode): WidgetDef => ({ id: `k-${id}`, title, section: 'glance', kind: 'Number', icon, size: 's', render: () => <BriefKpi id={id} days={days} icon={icon} fallback={title} /> })
  return [
    kpi('att', 'Attendance', <ClipboardCheck />), kpi('fees', 'Fees collected', <Wallet />), kpi('apps', 'New applications', <UserPlus />), kpi('due', 'Fees outstanding', <AlertTriangle />),
    { id: 'learners', title: 'Active learners', section: 'glance', kind: 'Number', icon: <GraduationCap />, size: 's', render: () => <StatCard label={t('dash.learners')} value={d.counts.learners.toLocaleString()} icon={<GraduationCap />} hint={`${d.counts.sections} sections`} to="/learners" /> },
    { id: 'staff', title: 'Staff', section: 'glance', kind: 'Number', icon: <Users />, size: 's', render: () => <StatCard label={t('dash.staff')} value={d.counts.staff} icon={<Users />} hint={`1 : ${Math.round(d.counts.learners / Math.max(1, d.counts.staff))} staff to learners`} to="/staff" tone="info" /> },
    { id: 'programmes', title: 'Programmes', section: 'glance', kind: 'Number', icon: <BookOpen />, size: 's', render: () => <StatCard label={t('dash.programmes')} value={d.counts.programs} icon={<BookOpen />} hint={`${d.counts.sections} ${t('dash.sections').toLowerCase()}`} to="/academics" /> },
    { id: 'avgAtt', title: d.scholars > 0 ? 'PhD scholars' : 'Average attendance', section: 'glance', kind: 'Number', icon: d.scholars > 0 ? <FlaskConical /> : <TrendingUp />, size: 's', render: () => d.scholars > 0 ? <StatCard label="PhD scholars" value={d.scholars} icon={<FlaskConical />} to="/research" /> : <StatCard label={t('dash.avgAttendance')} value={d.avgAttendance === null ? '—' : `${d.avgAttendance}%`} icon={<TrendingUp />} spark={d.trend.map((x) => x.pct)} to="/attendance" tone="success" /> },
    { id: 'feeRate', title: 'Fee collection rate', section: 'glance', kind: 'Number', icon: <Wallet />, size: 's', render: () => <ExtraKpi pick="fees" /> },
    { id: 'openApps', title: 'Open applications', section: 'glance', kind: 'Number', icon: <UserPlus />, size: 's', render: () => <ExtraKpi pick="admissions" /> },
    { id: 'marks', title: 'Marks entry', section: 'glance', kind: 'Number', icon: <FileSpreadsheet />, size: 's', render: () => <ExtraKpi pick="marks" /> },
    { id: 'library', title: 'Library books out', section: 'glance', kind: 'Number', icon: <Library />, size: 's', render: () => <ExtraKpi pick="library" /> },
    { id: 'todo', title: 'What to do first', section: 'today', kind: 'List', icon: <ListChecks />, size: 'm', render: () => <TodoWidget days={days} /> },
    { id: 'attention', title: 'Needs attention', section: 'today', kind: 'List', icon: <AlertTriangle />, size: 'm', render: () => <AttentionWidget days={days} /> },
    { id: 'today', title: 'Today at school', section: 'today', kind: 'Chart', icon: <School />, size: 'full', render: () => <Block><TodayAtSchool /></Block> },
    { id: 'setup', title: 'Getting started', section: 'today', kind: 'List', icon: <Rocket />, size: 'full', render: () => <SetupWidget /> },
    { id: 'toGrade', title: 'Submissions to grade', section: 'learning', kind: 'Number', icon: <PencilLine />, size: 's', render: () => <LmsKpi pick="toGrade" /> },
    { id: 'submitted', title: 'Coursework submitted', section: 'learning', kind: 'Number', icon: <ClipboardCheck />, size: 's', render: () => <LmsKpi pick="submitted" /> },
    { id: 'quiz', title: 'Quiz average', section: 'learning', kind: 'Number', icon: <BarChart3 />, size: 's', render: () => <LmsKpi pick="quiz" /> },
    { id: 'risk', title: 'At-risk learners (AI)', section: 'learning', kind: 'Number', icon: <BrainCircuit />, size: 's', render: () => <LmsKpi pick="risk" /> },
    { id: 'atRisk', title: 'Learners at risk', section: 'learning', kind: 'List', icon: <BrainCircuit />, size: 'm', render: () => <WidgetCard title={t('dash.atRisk')} subtitle="Below 75% attendance, with the reasons" to="/insights">
      {!d.atRisk.length ? <WidgetEmpty icon={<BrainCircuit />} text="No learners flagged." /> : <div className="divide-y divide-border">{d.atRisk.slice(0, 6).map((l) => (
        <Link key={l.id} to={`/learners/${l.id}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted/60"><LearnerFace name={`${l.firstName} ${l.lastName}`} photo={l.photo} /><span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{l.firstName} {l.lastName}</span><span className="block truncate text-xs text-muted-foreground">{l.sectionName} · {l.factors.join(' · ')}</span></span><Badge variant={l.riskScore >= 35 ? 'danger' : 'warning'}>Risk {l.riskScore}</Badge></Link>))}</div>}
    </WidgetCard> },
    { id: 'trend', title: 'Attendance trend', section: 'trends', kind: 'Chart', icon: <TrendingUp />, size: 'l', render: () => <TrendWidget d={d} t={t} /> },
    { id: 'marked', title: 'Registers marked today', section: 'trends', kind: 'Chart', icon: <Layers />, size: 's', render: () => <MarkedWidget d={d} /> },
    { id: 'gender', title: 'Gender mix', section: 'trends', kind: 'Chart', icon: <PieChart />, size: 'm', render: () => <WidgetCard title={t('dash.gender')}><Donut height={130} data={[{ label: 'Female', value: d.gender.F }, { label: 'Male', value: d.gender.M }, ...(d.gender.X ? [{ label: 'Non-binary / undisclosed', value: d.gender.X }] : [])]} /></WidgetCard> },
    { id: 'byLevel', title: 'Learners by level', section: 'trends', kind: 'Chart', icon: <BarChart3 />, size: 'm', render: () => <WidgetCard title={t('dash.byLevel')} to="/learners"><HBarChart data={[...d.byLevel].sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level)).map((l) => ({ label: t(`levels.${l.level}`), value: l.count }))} /></WidgetCard> },
    { id: 'upcoming', title: 'Coming up', section: 'activity', kind: 'List', icon: <CalendarDays />, size: 'm', render: () => <UpcomingWidget /> },
    { id: 'audit', title: 'Recent activity', section: 'activity', kind: 'List', icon: <ScrollText />, size: 'm', render: () => <AuditWidget items={d.recentAudit} /> },
    { id: 'notices', title: 'Notices', section: 'activity', kind: 'List', icon: <Megaphone />, size: 'm', render: () => <NoticesWidget /> },
    { id: 'inbox', title: 'Messages', section: 'activity', kind: 'List', icon: <MessageSquare />, size: 'm', render: () => <InboxWidget /> },
    { id: 'quick', title: 'Quick links', section: 'activity', kind: 'List', icon: <Sun />, size: 'm', render: () => <WidgetCard title="Quick links"><div className="divide-y divide-border">
      <ListRow icon={<Wallet />} title="Fee counter" sub="Collect fees and print receipts" to="/fees/counter" />
      <ListRow icon={<AlertTriangle />} tone="warning" title="Defaulters" sub="Overdue fees by class" to="/fees/defaulters" />
      <ListRow icon={<FileSpreadsheet />} title="Report cards" sub="Print a class" to="/exams/report-cards" />
      <ListRow icon={<ClipboardCheck />} title="Attendance register" sub="Monthly register" to="/attendance/register" />
    </div></WidgetCard> },
  ]
}

function ExtraKpi({ pick }: { pick: 'fees' | 'admissions' | 'marks' | 'library' }) {
  const f = useFormat()
  const q = useExtras()
  const d = q.data as DashboardExtrasAdmin | undefined
  if (!d) return <Skeleton className="h-36" />
  if (pick === 'fees') return <StatCard label="Fee collection rate" value={f.pct(d.fees.rate)} icon={<Wallet />} hint={`${d.fees.overdue} overdue invoices`} to="/fees" tone="success" />
  if (pick === 'admissions') return <StatCard label="Open applications" value={d.admissions.open} icon={<UserPlus />} hint={`${d.admissions.newThisWeek} new this week · ${d.admissions.offered} offers`} to="/admissions" />
  if (pick === 'marks') return <StatCard label={d.marks ? `${d.marks.name} marks` : 'Next assessment'} value={d.marks ? `${d.marks.entered}/${d.marks.expected}` : d.nextExam ? f.date(d.nextExam.startDate, { day: 'numeric', month: 'short' }) : '—'} icon={<FileSpreadsheet />} hint={d.marks ? 'mark sheets entered' : d.nextExam?.name} to="/exams" tone="warning" />
  return <StatCard label="Library books out" value={d.library.issued} icon={<Library />} hint={`${d.library.overdue} overdue`} to="/library" tone="info" />
}

function LmsKpi({ pick }: { pick: 'toGrade' | 'submitted' | 'quiz' | 'risk' }) {
  const q = useQuery({ queryKey: ['lms-summary'], queryFn: () => api.get<LmsSummary>('/lms/summary') })
  const d = q.data?.kind === 'teacher' ? q.data : null
  if (!d) return <Skeleton className="h-36" />
  if (pick === 'toGrade') return <StatCard label="Submissions to grade" value={d.toGrade} icon={<PencilLine />} hint="AI drafts the scores" to="/learn" tone="warning" />
  if (pick === 'submitted') return <StatCard label="Coursework submitted" value={d.submissionRate === null ? '—' : `${d.submissionRate}%`} icon={<ClipboardCheck />} hint={`${d.lessons} lessons published`} to="/learn" />
  if (pick === 'quiz') return <StatCard label="Quiz average" value={d.quizAvg === null ? '—' : `${d.quizAvg}%`} icon={<BarChart3 />} hint="Across all classes" to="/learn" tone="info" />
  return <StatCard label="At-risk learners" value={d.highRisk} icon={<BrainCircuit />} hint={`${d.mediumRisk} medium risk · explainable`} to="/insights" tone="danger" />
}

function TrendWidget({ d, t }: { d: AdminDashboard; t: (k: string) => string }) {
  const f = useFormat()
  return <WidgetCard title={t('dash.attendanceTrend')} subtitle={`${t('dash.avgAttendance')}: ${f.pct(d.avgAttendance)}`} to="/attendance/register">
    <TrendChart data={d.trend.map((x) => ({ label: f.date(x.date, { day: 'numeric', month: 'short' }), value: x.pct }))} format={(n) => f.pct(n)} />
  </WidgetCard>
}

function MarkedWidget({ d }: { d: AdminDashboard }) {
  const pct = d.sectionsTotal ? Math.round((d.markedToday / d.sectionsTotal) * 100) : 0
  return <WidgetCard title="Registers marked today" subtitle={`${d.markedToday} of ${d.sectionsTotal} classes`} to="/attendance">
    <p className="text-[26px] font-semibold tabular-nums">{pct}%</p>
    <Progress className="mt-2" value={pct} tone={pct === 100 ? 'success' : 'brand'} />
  </WidgetCard>
}
