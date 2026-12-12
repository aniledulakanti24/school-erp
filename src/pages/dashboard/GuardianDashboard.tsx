import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import {
  Award, BarChart3, Bell, BookOpen, CalendarCheck, CalendarDays, Camera, ClipboardCheck, Clock, Library, ListChecks, Mail, Megaphone, MessageSquare,
  NotebookPen, PartyPopper, PlayCircle, Printer, Sparkles, Sun, Video, Wallet, X, Target } from 'lucide-react'
import { api } from '@/lib/api'
import type { DashboardExtrasLearner, GuardianDashboard, InvoiceView, LearnerSummary, LmsSummary, ThreadRow } from '@/lib/apiTypes'
import { useFormat, useMe, useSession } from '@/lib/session'
import { ChildSwitcher, ProfileSwitcher, toSwitchKid } from '@/components/ChildSwitcher'
import { cn, firstName } from '@/lib/utils'
import type { CalendarEvent, DailyLog, HomeworkEntry, Moment } from '@/types'
import { TrendChart } from '@/components/charts'
import { FocusWidget, SubjectMarksWidget, useLearnerProgress } from './widgets'
import { HomeAside, HomeLayout, WelcomeBanner } from '@/components/HomeLayout'
import { AttendanceStrip } from '@/components/learner-widgets'
import { ListRow, WidgetBoard, WidgetCard, WidgetEmpty, type WidgetDef } from '@/components/WidgetBoard'
import { Badge, Button, PageHeader, StatCard } from '@/components/ui'
import { HomeBusCard, ParentShortcuts } from '@/components/QuickActions'

type Extra = DashboardExtrasLearner['children'][number]
type Lms = Extract<LmsSummary, { kind: 'learner' }>['children'][number]
type Diary = HomeworkEntry & { course?: string; acked?: boolean }
type Notice = { id: string; title: string; body: string; createdAt: string }
type Brief = { actions: { id: string; title: string; why: string; to: string }[] }
const MOOD: Record<string, string> = { HAPPY: '😊', CALM: '🙂', TIRED: '😴', UPSET: '😢' }

const SECTIONS = [
  { id: 'glance', label: 'At a glance' },
  { id: 'today', label: 'My child today' },
  { id: 'learning', label: 'Learning and progress' },
  { id: 'school', label: 'School and payments' },
]
const DEFAULTS = ['attendance', 'homework', 'fees', 'results', 'todo', 'focus', 'classes', 'diary', 'daily', 'subjects', 'trend', 'notices', 'events', 'feeSchedule', 'photos']

/** Family home, built like the CRM dashboard: child switcher, customisable widgets in sections, reminders and a short tour. */
export default function GuardianDashboardView({ d }: { d: GuardianDashboard }) {
  const { t } = useTranslation()
  const { user } = useMe()
  const f = useFormat()
  const [kidId, setKid] = useState(d.children[0]?.learner.id ?? '')
  const lp = useLearnerProgress(kidId || d.children[0]?.learner.id)
  const kid = d.children.find((c) => c.learner.id === kidId) ?? d.children[0]
  const sk = d.children.map((c) => toSwitchKid(c.learner))
  const extras = useQuery({ queryKey: ['dashboard-extras'], queryFn: () => api.get<DashboardExtrasLearner>('/dashboard/extras') })
  const lms = useQuery({ queryKey: ['lms-summary'], queryFn: () => api.get<LmsSummary>('/lms/summary') })
  const ex = extras.data?.children?.find((c) => c.learnerId === kid?.learner.id)
  const lmsKid = lms.data?.kind === 'learner' ? lms.data.children.find((c) => c.learnerId === kid?.learner.id) : undefined
  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const widgets = useMemo(() => kid ? buildWidgets(kid, ex, lmsKid, extras.data?.announcements ?? []) : [], [kid, ex, lmsKid, extras.data])
  if (!kid) return <PageHeader title={t('dash.welcome', { name: user.name })} />
  return (
    <>
      <HomeLayout aside={<HomeAside name={`${kid.learner.firstName} ${kid.learner.lastName}`} role={`${kid.learner.sectionName} · ${kid.learner.programName}`} photo={kid.learner.photo} progressTitle={`${kid.learner.firstName}’s subjects`} progress={lp.progress} switcher={<ProfileSwitcher kids={sk} value={kid.learner.id} onChange={setKid} />} />}>
      <div className="hidden sm:block"><PageHeader title="Dashboard" description={f.date(new Date().toISOString(), { weekday: 'long', day: 'numeric', month: 'long' })} actions={<ChildSwitcher mode="small" className="hidden md:block xl:hidden" kids={sk} value={kid.learner.id} onChange={setKid} />} /></div>
      <ChildSwitcher mode="swipe" className="mb-5 md:hidden" kids={sk} value={kid.learner.id} onChange={setKid} />
      <WelcomeBanner kind="parent" title={<><span>{greet}</span>, {firstName(user.name)}!</>} message={<>{kid.learner.firstName} has attended <b>{kid.attendance.pct ?? '—'}%</b> of school days this term.{lp.focus ? <> This week, help with <b>{lp.focus}</b>.</> : ''}</>} />
      <HomeBusCard learnerId={kid.learner.id} />
      <ParentShortcuts />
      <WidgetBoard storageKey={`unifiedtree-erp-board-${user.id}`} sections={SECTIONS} widgets={widgets} defaults={DEFAULTS}
        toolbar={<>
          <Link to="/fees" className="hidden sm:block"><Button variant="outline"><Wallet />Pay fees</Button></Link>
          <Link to="/communication?tab=messages&new=1" className="hidden sm:block"><Button variant="outline"><MessageSquare />Message teacher</Button></Link>
          <Button variant="outline" onClick={() => window.print()}><Printer />Print or PDF</Button>
        </>} />
      </HomeLayout>
      <Reminders kids={d.children} />
      <WelcomeTour name={firstName(user.name)} userId={user.id} />
    </>
  )
}

function buildWidgets(kid: LearnerSummary, ex: Extra | undefined, lms: Lms | undefined, notices: Notice[]): WidgetDef[] {
  const id = kid.learner.id
  const first = kid.learner.firstName
  return [
    { id: 'attendance', title: 'Attendance', section: 'glance', kind: 'Number', icon: <ClipboardCheck />, size: 's', render: () => <AttendanceKpi kid={kid} /> },
    { id: 'homework', title: 'Homework due', section: 'glance', kind: 'Number', icon: <NotebookPen />, size: 's', render: () => <HomeworkKpi id={id} /> },
    { id: 'fees', title: 'Fees due', section: 'glance', kind: 'Number', icon: <Wallet />, size: 's', render: () => <FeesKpi ex={ex} /> },
    { id: 'results', title: 'Latest results', section: 'glance', kind: 'Number', icon: <Award />, size: 's', render: () => <StatCard label="Latest results" icon={<Award />} value={ex?.overall == null ? '—' : `${ex.overall}%`} hint={ex?.overallGrade ? `Grade ${ex.overallGrade}${ex.rank ? ` · rank ${ex.rank}/${ex.classSize}` : ''}` : 'No results yet'} to="/results" tone="info" /> },
    { id: 'learning', title: 'Lessons completed', section: 'glance', kind: 'Number', icon: <BookOpen />, size: 's', render: () => <StatCard label="Lessons completed" icon={<BookOpen />} value={lms ? `${lms.completed}/${lms.lessons}` : '—'} hint={lms?.todo ? `${lms.todo} things to do` : 'All caught up'} to="/learn" /> },
    { id: 'messages', title: 'Unread messages', section: 'glance', kind: 'Number', icon: <Mail />, size: 's', render: () => <MessagesKpi /> },
    { id: 'events', title: 'Coming up', section: 'school', kind: 'List', icon: <CalendarDays />, size: 'm', render: () => <EventsWidget /> },
    { id: 'eventsKpi', title: 'Events this week', section: 'glance', kind: 'Number', icon: <CalendarDays />, size: 's', render: () => <EventsKpi /> },
    { id: 'library', title: 'Library books', section: 'glance', kind: 'Number', icon: <Library />, size: 's', render: () => <StatCard label="Library books" icon={<Library />} value={ex?.loans.length ?? 0} hint={ex?.loans[0] ? `${ex.loans[0].bookTitle} · due ${ex.loans[0].dueOn}` : 'None borrowed'} to="/library" tone="info" /> },
    { id: 'todo', title: 'What to do first', section: 'today', kind: 'List', icon: <ListChecks />, size: 'm', render: () => <TodoWidget /> },
    { id: 'classes', title: 'Today’s classes', section: 'today', kind: 'List', icon: <Clock />, size: 'm', render: () => <ClassesWidget kid={kid} /> },
    { id: 'diary', title: 'Homework diary', section: 'today', kind: 'List', icon: <NotebookPen />, size: 'm', render: () => <DiaryWidget id={id} first={first} /> },
    { id: 'daily', title: 'Daily report', section: 'today', kind: 'List', icon: <Sun />, size: 'm', render: () => <DailyWidget id={id} /> },
    { id: 'focus', title: 'Where to focus', section: 'learning', kind: 'List', icon: <Target />, size: 'm', render: () => <FocusWidget learnerId={id} /> },
    { id: 'subjects', title: 'Marks by subject', section: 'learning', kind: 'Chart', icon: <BarChart3 />, size: 'm', render: () => <SubjectMarksWidget learnerId={id} /> },
    { id: 'trend', title: 'Attendance trend', section: 'learning', kind: 'Chart', icon: <CalendarCheck />, size: 'm', render: () => <TrendWidget kid={kid} /> },
    { id: 'strip', title: 'Recent attendance', section: 'learning', kind: 'Chart', icon: <ClipboardCheck />, size: 'm', render: () => <WidgetCard title="Recent attendance" subtitle="Last school days" to={`/learners/${id}`}><AttendanceStrip recent={kid.attendance.recent.slice(-20)} /></WidgetCard> },
    { id: 'next', title: 'Next in learning', section: 'learning', kind: 'List', icon: <PlayCircle />, size: 'm', render: () => <NextWidget lms={lms} /> },
    { id: 'notices', title: 'Notices', section: 'school', kind: 'List', icon: <Megaphone />, size: 'm', render: () => <NoticesWidget items={notices} /> },
    { id: 'feeSchedule', title: 'Fee schedule', section: 'school', kind: 'List', icon: <Wallet />, size: 'm', render: () => <FeeScheduleWidget id={id} /> },
    { id: 'photos', title: 'Class photos', section: 'school', kind: 'List', icon: <Camera />, size: 'm', render: () => <PhotosWidget /> },
    { id: 'inbox', title: 'Messages from school', section: 'school', kind: 'List', icon: <MessageSquare />, size: 'm', render: () => <InboxWidget /> },
  ]
}

// ---------------- figures ----------------
function weeklyPct(kid: LearnerSummary) {
  const r = kid.attendance.recent
  const weeks: number[] = []
  // whole school weeks counted back from the latest day, so the newest point is never a one-day "week"
  for (let end = r.length; end - 5 >= 0; end -= 5) { const chunk = r.slice(end - 5, end); weeks.unshift(Math.round((chunk.filter((x) => x.status === 'P' || x.status === 'L').length / chunk.length) * 100)) }
  return weeks
}
function AttendanceKpi({ kid }: { kid: LearnerSummary }) {
  const w = weeklyPct(kid)
  const delta = w.length >= 2 ? w[w.length - 1] - w[w.length - 2] : null
  return <StatCard label={`${kid.learner.firstName}’s attendance`} icon={<ClipboardCheck />} value={kid.attendance.pct === null ? '—' : `${kid.attendance.pct}%`} delta={delta === null || delta === 0 ? undefined : { text: `${delta > 0 ? '+' : ''}${delta} pts`, good: delta > 0 }} hint={`${kid.attendance.counts.A ?? 0} absences this term`} spark={w} to={`/learners/${kid.learner.id}`} tone={kid.attendance.pct !== null && kid.attendance.pct < 75 ? 'danger' : 'brand'} />
}
function HomeworkKpi({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['diary', id], queryFn: () => api.get<{ entries: Diary[] }>(`/diary?learnerId=${id}`) })
  const today = new Date().toISOString().slice(0, 10)
  const open = (q.data?.entries ?? []).filter((e) => e.dueDate >= today)
  const unsigned = (q.data?.entries ?? []).filter((e) => !e.acked).length
  return <StatCard label="Homework due" icon={<NotebookPen />} value={open.length} hint={unsigned ? `${unsigned} to sign in the diary` : 'All signed'} to="/diary" tone={unsigned ? 'warning' : 'brand'} />
}
function FeesKpi({ ex }: { ex?: Extra }) {
  const f = useFormat()
  return <StatCard label="Fees due" icon={<Wallet />} value={ex ? f.money(ex.feeBalance) : '—'} hint={!ex ? '' : ex.feeBalance <= 0 ? 'All paid' : ex.feeOverdue ? 'Overdue — pay now' : 'Due soon'} to="/fees" tone={ex && ex.feeBalance > 0 ? (ex.feeOverdue ? 'danger' : 'warning') : 'success'} />
}
function MessagesKpi() {
  const q = useQuery({ queryKey: ['messages'], queryFn: () => api.get<ThreadRow[]>('/messages') })
  const unread = (q.data ?? []).reduce((a, t) => a + t.unread, 0)
  return <StatCard label="Unread messages" icon={<Mail />} value={unread} hint={`${q.data?.length ?? 0} conversations`} to="/communication?tab=messages" tone={unread ? 'info' : 'brand'} />
}
function useCalendar() { return useQuery({ queryKey: ['calendar-upcoming'], queryFn: () => api.get<{ upcoming: CalendarEvent[] }>('/calendar') }) }
function EventsKpi() {
  const f = useFormat()
  const q = useCalendar()
  const week = new Date(); week.setDate(week.getDate() + 7)
  const soon = (q.data?.upcoming ?? []).filter((e) => e.date <= week.toISOString().slice(0, 10))
  return <StatCard label="Events this week" icon={<CalendarDays />} value={soon.length} hint={q.data?.upcoming[0] ? `Next: ${q.data.upcoming[0].title} · ${f.date(q.data.upcoming[0].date, { day: 'numeric', month: 'short' })}` : 'Nothing scheduled'} to="/calendar" />
}

// ---------------- lists ----------------
function TodoWidget() {
  const q = useQuery({ queryKey: ['briefing', 30], queryFn: () => api.get<Brief>('/briefing?days=30') })
  const items = q.data?.actions ?? []
  return <WidgetCard title="What to do first" subtitle="Ranked by what’s due soonest">
    {!items.length ? <WidgetEmpty icon={<PartyPopper />} text="Nothing to do — you’re all caught up." /> : <div className="divide-y divide-border">{items.slice(0, 5).map((a) => <ListRow key={a.id} icon={/fee|pay/i.test(a.title) ? <Wallet /> : /diary|sign/i.test(a.title) ? <NotebookPen /> : /ptm|meeting|slot/i.test(a.title) ? <CalendarDays /> : <ListChecks />} tone={/overdue|fee/i.test(a.title + a.why) ? 'warning' : 'brand'} title={a.title} sub={a.why} to={a.to} />)}</div>}
  </WidgetCard>
}
function ClassesWidget({ kid }: { kid: LearnerSummary }) {
  const { me } = useSession()
  const now = new Date(); const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const today = [...kid.today].sort((a, b) => a.period - b.period)
  return <WidgetCard title="Today’s classes" subtitle={`${kid.learner.firstName} · ${kid.learner.sectionName}`} to="/timetable">
    {!today.length ? <WidgetEmpty icon={<CalendarCheck />} text="No classes today." /> : <div className="divide-y divide-border">{today.map((s) => { const p = me?.periods?.find((x) => x.no === s.period); const on = !!p && p.start <= hhmm && hhmm < p.end; return (
      <div key={s.id} className={cn('-mx-2 flex items-center gap-3 rounded-lg px-2 py-1.5', on && 'bg-brand-soft')}>
        <span className="w-12 shrink-0 text-[13px] font-medium tabular-nums">{p?.start}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{s.courseName}</span><span className="block truncate text-xs text-muted-foreground">{s.staffName}</span></span>
        {on && <Badge variant="success">Now</Badge>}
      </div>) })}</div>}
  </WidgetCard>
}
function DiaryWidget({ id, first }: { id: string; first: string }) {
  const f = useFormat()
  const q = useQuery({ queryKey: ['diary', id], queryFn: () => api.get<{ entries: Diary[] }>(`/diary?learnerId=${id}`) })
  const list = (q.data?.entries ?? []).slice(0, 5)
  return <WidgetCard title="Homework diary" subtitle={`${first}’s latest homework`} to="/diary">
    {!list.length ? <WidgetEmpty icon={<NotebookPen />} text="No homework posted." /> : <div className="divide-y divide-border">{list.map((e) => <ListRow key={e.id} icon={<NotebookPen />} tone={e.acked ? 'success' : 'warning'} title={e.title} sub={`${e.course ?? ''} · due ${f.date(e.dueDate, { day: 'numeric', month: 'short' })}`} right={e.acked ? <Badge variant="success">signed</Badge> : <Badge variant="warning">sign</Badge>} to="/diary" />)}</div>}
  </WidgetCard>
}
function DailyWidget({ id }: { id: string }) {
  const f = useFormat()
  const q = useQuery({ queryKey: ['daily', 'child', id], queryFn: () => api.get<{ logs: DailyLog[] }>(`/daily/child?learnerId=${id}`), retry: false })
  const d = q.data?.logs[0]
  return <WidgetCard title="Daily report" subtitle={d ? f.date(d.date, { weekday: 'long', day: 'numeric', month: 'short' }) : 'From the class teacher'} to="/daily">
    {!d ? <WidgetEmpty icon={<Sun />} text="Daily reports are for nursery to Grade 3." /> : <div className="space-y-2 text-[13px]">
      <div className="flex items-center gap-3"><span className="text-3xl">{MOOD[d.mood]}</span><p className="font-medium">{d.highlight || 'A good day at school'}</p></div>
      <div className="flex flex-wrap gap-1.5">{d.meals.map((m) => <Badge key={m.meal} variant={m.ate === 'NONE' ? 'danger' : m.ate === 'SOME' ? 'warning' : 'success'}>{m.meal.toLowerCase()}: {m.ate.toLowerCase()}</Badge>)}{d.napMins !== null && <Badge variant="info">nap {d.napMins} min</Badge>}</div>
      {d.note && <p className="rounded-lg bg-muted px-3 py-2"><b>{d.by}:</b> {d.note}</p>}
    </div>}
  </WidgetCard>
}
function NextWidget({ lms }: { lms?: Lms }) {
  const f = useFormat()
  return <WidgetCard title="Next in learning" to="/learn">
    {!lms?.nextLesson && !lms?.nextLive ? <WidgetEmpty icon={<PlayCircle />} text="All lessons done." /> : <div className="divide-y divide-border">
      {lms?.nextLesson && <ListRow icon={<PlayCircle />} title={lms.nextLesson.title} sub={lms.nextLesson.courseName} to={`/learn/${lms.nextLesson.sectionId}/${lms.nextLesson.courseId}?lesson=${lms.nextLesson.id}`} />}
      {lms?.nextLive && <ListRow icon={<Video />} tone="info" title={lms.nextLive.title} sub={f.date(lms.nextLive.startsAt, { weekday: 'long', hour: 'numeric', minute: '2-digit' })} to={`/live/${lms.nextLive.id}`} />}
    </div>}
  </WidgetCard>
}
function NoticesWidget({ items }: { items: Notice[] }) {
  const f = useFormat()
  return <WidgetCard title="Notices" to="/communication">
    {!items.length ? <WidgetEmpty icon={<Megaphone />} text="No notices." /> : <div className="divide-y divide-border">{items.slice(0, 4).map((a) => <ListRow key={a.id} icon={<Megaphone />} title={a.title} sub={`${f.date(a.createdAt, { day: 'numeric', month: 'short' })} · ${a.body}`} to="/communication" />)}</div>}
  </WidgetCard>
}
function EventsWidget() {
  const q = useCalendar()
  const list = q.data?.upcoming ?? []
  return <WidgetCard title="Coming up" subtitle="Events, holidays and PTMs" to="/calendar">
    {!list.length ? <WidgetEmpty icon={<CalendarDays />} text="Nothing scheduled." /> : <div className="space-y-1">{list.slice(0, 5).map((e) => (
      <Link key={e.id} to="/calendar" className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-muted/60">
        <span className="flex w-11 shrink-0 flex-col items-center rounded-lg border border-border py-1 leading-none"><span className="text-[10px] uppercase text-muted-foreground">{new Date(e.date + 'T12:00:00').toLocaleDateString('en', { month: 'short' })}</span><span className="text-base font-semibold">{Number(e.date.slice(8))}</span></span>
        <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{e.title}</span><span className="text-xs text-muted-foreground">{e.kind.toLowerCase()}</span></span>
      </Link>))}</div>}
  </WidgetCard>
}
function FeeScheduleWidget({ id }: { id: string }) {
  const f = useFormat()
  const q = useQuery({ queryKey: ['fees', 'invoices', 'mine'], queryFn: () => api.get<InvoiceView[]>('/fees/invoices') })
  const list = (q.data ?? []).filter((i) => i.learnerId === id).sort((a, b) => b.dueDate.localeCompare(a.dueDate)).slice(0, 5)
  return <WidgetCard title="Fee schedule" to="/fees">
    {!list.length ? <WidgetEmpty icon={<Wallet />} text="No invoices." /> : <div className="divide-y divide-border">{list.map((i) => <ListRow key={i.id} icon={<Wallet />} tone={i.status === 'PAID' ? 'success' : i.status === 'OVERDUE' ? 'danger' : 'warning'} title={i.title} sub={`Due ${f.date(i.dueDate, { day: 'numeric', month: 'short', year: 'numeric' })}`} right={<span className="text-[13px] font-medium tabular-nums">{i.balance > 0 ? f.money(i.balance) : <Badge variant="success">paid</Badge>}</span>} to="/fees" />)}</div>}
  </WidgetCard>
}
function PhotosWidget() {
  const q = useQuery({ queryKey: ['moments', undefined], queryFn: () => api.get<{ feed: (Moment & { section: string })[] }>('/moments') })
  const list = (q.data?.feed ?? []).slice(0, 6)
  return <WidgetCard title="Class photos" to="/moments">
    {!list.length ? <WidgetEmpty icon={<Camera />} text="No photos yet." /> : <div className="grid grid-cols-3 gap-2">{list.map((m) => <Link key={m.id} to="/moments" className="overflow-hidden rounded-lg border border-border"><img src={m.image} alt={m.caption} className="aspect-[4/3] w-full object-cover" loading="lazy" /></Link>)}</div>}
  </WidgetCard>
}
function InboxWidget() {
  const f = useFormat()
  const q = useQuery({ queryKey: ['messages'], queryFn: () => api.get<ThreadRow[]>('/messages') })
  const list = (q.data ?? []).slice(0, 4)
  return <WidgetCard title="Messages from school" to="/communication?tab=messages">
    {!list.length ? <WidgetEmpty icon={<MessageSquare />} text="No messages." /> : <div className="divide-y divide-border">{list.map((t) => <ListRow key={t.id} icon={<MessageSquare />} tone={t.unread ? 'info' : 'brand'} title={t.with.map((w) => w.name).join(', ')} sub={t.last?.body ?? t.subject} right={t.last && <span className="text-xs text-muted-foreground">{f.date(t.last.at, { day: 'numeric', month: 'short' })}</span>} to="/communication?tab=messages" />)}</div>}
  </WidgetCard>
}

// ---------------- charts ----------------
function TrendWidget({ kid }: { kid: LearnerSummary }) {
  const w = weeklyPct(kid)
  return <WidgetCard title="Attendance trend" subtitle="Week by week" to={`/learners/${kid.learner.id}`}>
    {w.length < 2 ? <WidgetEmpty icon={<CalendarCheck />} text="Not enough days yet." /> : <TrendChart data={w.map((v, i) => ({ label: `Week ${i + 1}`, value: v }))} />}
  </WidgetCard>
}

// ---------------- reminders (CRM-style pop-up) ----------------
type Reminder = { id: string; title: string; when: string; tone: 'warning' | 'danger'; action: { label: string; to: string } }
const SNOOZE_KEY = 'unifiedtree-erp-reminders'
function Reminders({ kids }: { kids: LearnerSummary[] }) {
  const f = useFormat()
  const nav = useNavigate()
  const [snoozed, setSnoozed] = useState<Record<string, number>>(() => { try { return JSON.parse(localStorage.getItem(SNOOZE_KEY) ?? '{}') as Record<string, number> } catch { return {} } })
  const invoices = useQuery({ queryKey: ['fees', 'invoices', 'mine'], queryFn: () => api.get<InvoiceView[]>('/fees/invoices') })
  const diary = useQuery({ queryKey: ['diary', kids[0]?.learner.id], queryFn: () => api.get<{ entries: Diary[] }>(`/diary?learnerId=${kids[0]?.learner.id}`), enabled: !!kids[0] })
  const [now] = useState(() => Date.now())
  const list: Reminder[] = [
    ...(invoices.data ?? []).filter((i) => i.balance > 0 && Date.parse(i.dueDate) - now < 5 * 86400_000).map((i) => ({ id: `fee-${i.id}`, title: `${i.title} — ${f.money(i.balance)} due`, when: i.status === 'OVERDUE' ? `Was due ${f.date(i.dueDate, { day: 'numeric', month: 'short' })} · ${i.learnerName.split(' ')[0]}` : `Due ${f.date(i.dueDate, { day: 'numeric', month: 'short' })}`, tone: (i.status === 'OVERDUE' ? 'danger' : 'warning') as Reminder['tone'], action: { label: 'Pay now', to: '/fees' } })),
    ...(diary.data?.entries ?? []).filter((e) => !e.acked).slice(0, 2).map((e) => ({ id: `diary-${e.id}`, title: `Sign the diary: ${e.title}`, when: `${e.course ?? 'Homework'} · due ${f.date(e.dueDate, { day: 'numeric', month: 'short' })}`, tone: 'warning' as const, action: { label: 'Sign', to: '/diary' } })),
  ].filter((r) => !(snoozed[r.id] > now))
  const r = list[0]
  if (!r) return null
  const snooze = (ms: number) => { const next = { ...snoozed, [r.id]: Date.now() + ms }; setSnoozed(next); try { localStorage.setItem(SNOOZE_KEY, JSON.stringify(next)) } catch { /* private mode */ } }
  return (
    <div role="status" className={cn('fixed bottom-[5.25rem] start-3 end-3 z-40 rounded-2xl border bg-card p-2 shadow-pop sm:end-auto sm:w-[22rem] sm:p-3 lg:bottom-4 sm:start-4 print:hidden lg:start-72', r.tone === 'danger' ? 'border-danger/30' : 'border-warning/40')}>
      <div className="flex items-center gap-2.5 sm:items-start sm:gap-3">
        <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', r.tone === 'danger' ? 'bg-danger/10 text-danger' : 'bg-warning/12 text-warning')}><Bell className="size-4" /></span>
        <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-semibold sm:whitespace-normal">{r.title}</p><p className={cn('hidden text-xs sm:block', r.tone === 'danger' ? 'text-danger' : 'text-muted-foreground')}>{r.when}</p></div>
        <Button size="sm" className="sm:hidden" onClick={() => { snooze(3600_000); nav(r.action.to) }}>{r.action.label}</Button>
        <button aria-label="Dismiss" onClick={() => snooze(24 * 3600_000)} className="rounded p-1 text-muted-foreground hover:bg-muted"><X className="size-4" /></button>
      </div>
      <div className="mt-2 hidden flex-wrap gap-1.5 sm:flex">
        <Button size="sm" onClick={() => { snooze(3600_000); nav(r.action.to) }}>{r.action.label}</Button>
        <Button size="sm" variant="outline" onClick={() => snooze(3600_000)}>Snooze 1h</Button>
        <Button size="sm" variant="outline" onClick={() => snooze(24 * 3600_000)}>Tomorrow</Button>
        {list.length > 1 && <span className="ms-auto self-center text-xs text-muted-foreground">+{list.length - 1} more</span>}
      </div>
    </div>
  )
}

// ---------------- first-visit tour ----------------
const TOUR = [
  { title: 'Your children at a glance', body: 'Attendance, homework, fees and results for the child you pick at the top. Switch children with one tap.' },
  { title: 'Make it yours', body: 'Press Customize to move, resize or remove widgets, add new ones from the catalogue, or build a second dashboard.' },
  { title: 'Never miss what’s due', body: 'Reminders pop up for fees and diary signatures. Snooze them for an hour or until tomorrow.' },
]
function WelcomeTour({ name, userId }: { name: string; userId: string }) {
  const key = `unifiedtree-erp-tour-${userId}`
  const [step, setStep] = useState<number | null>(() => { try { return localStorage.getItem(key) ? null : -1 } catch { return null } })
  useEffect(() => { if (step === null) try { localStorage.setItem(key, '1') } catch { /* private mode */ } }, [step, key])
  if (step === null) return null
  const s = TOUR[step]
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label="Welcome">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 text-center shadow-pop">
        <span className="mx-auto flex size-11 items-center justify-center rounded-xl bg-brand-soft text-brand"><Sparkles className="size-5" /></span>
        {step < 0 ? <><p className="mt-3 text-lg font-semibold">Welcome, {name}</p><p className="mt-1 text-[13px] text-muted-foreground">A quick look around takes about 30 seconds.</p>
          <div className="mt-4 flex justify-center gap-2"><Button variant="outline" onClick={() => setStep(null)}>Skip</Button><Button onClick={() => setStep(0)}>Show me around</Button></div></>
          : <><p className="mt-3 text-xs text-muted-foreground">{step + 1} of {TOUR.length}</p><p className="mt-1 text-lg font-semibold">{s.title}</p><p className="mt-1 text-[13px] text-muted-foreground">{s.body}</p>
            <div className="mt-4 flex justify-center gap-2"><Button variant="outline" onClick={() => setStep(null)}>Close</Button><Button onClick={() => setStep(step + 1 < TOUR.length ? step + 1 : null)}>{step + 1 < TOUR.length ? 'Next' : 'Done'}</Button></div></>}
      </div>
    </div>
  )
}
