import { Link, useNavigate } from 'react-router-dom'
// Parent and student phone app: home, homework (sign in the app), fees (pay in the app), messages, more.
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Award, BadgeCheck, CalendarDays, CalendarRange, Check, CreditCard, FileSignature, HeartPulse, Home, KeyRound, Library, Megaphone,
  MessageSquare, MonitorPlay, MoreHorizontal, NotebookPen, ShoppingBag, Sun, UserRound, Utensils, Star,
} from 'lucide-react'
import { api } from '@/lib/api'
import type { AnnouncementRow, Dashboard, InvoiceView, LearnerSummary } from '@/lib/apiTypes'
import { errorMessage } from '@/lib/queries'
import { useFormat, useSession } from '@/lib/session'
import { ChildSwitcher, toSwitchKid } from '@/components/ChildSwitcher'
import { cn } from '@/lib/utils'
import type { CalendarEvent, DailyLog, HomeworkEntry } from '@/types'
import { Badge, Progress, Skeleton, useToast } from '@/components/ui'
import { PayDialog } from '@/pages/FeesPage'
import { PracticeDialog } from '@/pages/growth/PracticeDialog'
import { ParentToday } from '@/components/simple/ParentToday'
import { StudentPath } from '@/components/simple/StudentPath'
import { useSimple } from '@/i18n/simple'
import { FamilyPanels, FamilyQuick, type FamilyPanel } from './FamilyMore'
import { AppCard, AppEmpty, AppFrame, AppSection, AppStat, InboxTab, LinkRow, ThreadSheet, useThreads, type AppTab } from './shared'

type Tab = 'home' | 'diary' | 'fees' | 'inbox' | 'more'
type Diary = { entries: (HomeworkEntry & { course?: string; acked?: boolean })[] }
const STATUS_TONE: Record<string, string> = { P: 'bg-success', L: 'bg-warning', A: 'bg-danger', E: 'bg-info' }

export default function FamilyApp() {
  const { me } = useSession()
  const guardian = me?.user.role === 'GUARDIAN'
  const [tab, setTab] = useState<Tab>('home')
  const [kidIdx, setKid] = useState(0)
  const [thread, setThread] = useState<string | null>(null)
  const [paying, setPaying] = useState<InvoiceView | null>(null)
  const [panel, setPanel] = useState<FamilyPanel>(null)
  const dash = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dashboard>('/dashboard') })
  const kids: LearnerSummary[] = dash.data?.kind === 'guardian' ? dash.data.children : dash.data?.kind === 'student' ? [dash.data] : []
  const kid = kids[Math.min(kidIdx, kids.length - 1)]
  const threads = useThreads()
  const inv = useInvoices()
  const diary = useDiary(guardian ? kid?.learner.id : undefined, !!kid)
  const due = (inv.data ?? []).filter((i) => i.learnerId === kid?.learner.id && i.balance > 0).length
  const unsigned = guardian ? (diary.data?.entries ?? []).filter((e) => !e.acked).length : 0
  const tabs: AppTab<Tab>[] = [
    { id: 'home', label: 'Home', icon: <Home /> },
    { id: 'diary', label: 'Homework', icon: <NotebookPen />, badge: unsigned },
    { id: 'fees', label: 'Fees', icon: <CreditCard />, badge: due },
    { id: 'inbox', label: 'Inbox', icon: <MessageSquare />, badge: (threads.data ?? []).reduce((a, t) => a + t.unread, 0) },
    { id: 'more', label: 'More', icon: <MoreHorizontal /> },
  ]
  const sub = kids.length > 1 && kid && <ChildSwitcher mode="swipe" kids={kids.map((k) => toSwitchKid(k.learner))} value={kid.learner.id} onChange={(id) => setKid(Math.max(0, kids.findIndex((k) => k.learner.id === id)))} />
  return (
    <AppFrame tabs={tabs} tab={tab} onTab={setTab} sub={sub} overlay={<>
      {thread && <ThreadSheet id={thread} onClose={() => setThread(null)} />}
      {paying && <PayDialog invoice={paying} onClose={() => setPaying(null)} />}
      {kid && <FamilyPanels panel={panel} kid={kid} onClose={() => setPanel(null)} />}
    </>}>
      {!kid ? <Skeleton className="h-96" /> : tab === 'home' ? <SimpleHome kid={kid} guardian={guardian} go={setTab} unsigned={unsigned} pay={setPaying} panel={setPanel} />
        : tab === 'diary' ? <DiaryTab learnerId={kid.learner.id} guardian={guardian} />
        : tab === 'fees' ? <FeesTab learnerId={kid.learner.id} pay={setPaying} />
        : tab === 'inbox' ? <InboxTab open={setThread} />
        : <MoreTab guardian={guardian} kid={kid} open={setPanel} />}
    </AppFrame>
  )
}

/** Home: the simple screen first (traffic-light cards and tiles for parents, a learning path for students); the detailed view below on request. */
function SimpleHome({ kid, guardian, go, unsigned, pay, panel }: { kid: LearnerSummary; guardian: boolean; go: (t: Tab) => void; unsigned: number; pay: (i: InvoiceView) => void; panel: (p: FamilyPanel) => void }) {
  const nav = useNavigate()
  const { s } = useSimple()
  const [more, setMore] = useState(false)
  const [practice, setPractice] = useState<{ courseId: string; topicId: string; topic: string } | null>(null)
  return (
    <div className="space-y-5">
      {guardian
        ? <ParentToday kid={kid} on={{ pay, homework: () => go('diary'), fees: () => go('fees'), bus: () => panel('bus'), photos: () => panel('photos'), progress: () => nav('/growth'), absence: () => panel('absence'), practise: setPractice, meeting: () => panel('ptm') }} />
        : <StudentPath learnerId={kid.learner.id} firstName={kid.learner.firstName} onPractise={setPractice} greet={false} />}
      <button onClick={() => setMore(!more)} className="h-11 w-full rounded-xl border border-border-strong bg-card text-sm font-medium">{more ? s('simpleView') : s('seeMore')}</button>
      {more && <HomeTab kid={kid} guardian={guardian} go={go} unsigned={unsigned} />}
      {practice && <PracticeDialog learnerId={kid.learner.id} {...practice} onClose={() => setPractice(null)} />}
    </div>
  )
}

const useInvoices = () => useQuery({ queryKey: ['invoices', 'app'], queryFn: () => api.get<InvoiceView[]>('/fees/invoices') })
const useDiary = (learnerId: string | undefined, enabled = true) => useQuery({ queryKey: ['diary', 'app', learnerId], queryFn: () => api.get<Diary>(`/diary${learnerId ? `?learnerId=${learnerId}` : ''}`), enabled })

function HomeTab({ kid, guardian, go, unsigned }: { kid: LearnerSummary; guardian: boolean; go: (t: Tab) => void; unsigned: number }) {
  const f = useFormat()
  const { me } = useSession()
  const inv = useInvoices()
  const ann = useQuery({ queryKey: ['announcements'], queryFn: () => api.get<AnnouncementRow[]>('/announcements') })
  const cal = useQuery({ queryKey: ['calendar-upcoming'], queryFn: () => api.get<{ upcoming: CalendarEvent[] }>('/calendar') })
  const per = (n: number) => me?.periods?.find((p) => p.no === n)
  const now = new Date(); const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const today = [...kid.today].sort((a, b) => a.period - b.period)
  const balance = (inv.data ?? []).filter((i) => i.learnerId === kid.learner.id).reduce((a, i) => a + i.balance, 0)
  const pct = kid.attendance.pct
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2">
        <AppStat label={guardian ? `${kid.learner.firstName}’s attendance` : 'My attendance'} value={`${pct ?? '—'}%`} tone={pct !== null && pct < 75 ? 'danger' : pct !== null && pct < 85 ? 'warning' : 'success'} hint={pct !== null && pct < 75 ? 'Below the 75% minimum' : 'This term'} />
        <AppStat label="Fees due" value={inv.data ? (balance ? f.money(balance) : 'All paid') : '…'} tone={balance ? 'warning' : 'success'} hint={balance ? 'Tap to pay' : 'Nothing pending'} onClick={() => go('fees')} />
      </div>
      <div className="flex gap-0.5" aria-label="Last 20 school days">{kid.attendance.recent.slice(-20).map((r) => <span key={r.date} title={`${r.date} ${r.status}`} className={cn('h-2 flex-1 rounded-full', STATUS_TONE[r.status] ?? 'bg-muted')} />)}</div>
      {guardian && unsigned > 0 && (
        <button onClick={() => go('diary')} className="flex w-full items-center gap-3 rounded-xl border border-warning/40 bg-warning/10 p-3 text-start text-sm"><FileSignature className="size-5 text-warning" /><span className="flex-1"><span className="font-medium">{unsigned} diary {unsigned === 1 ? 'entry' : 'entries'} to sign</span><span className="block text-xs text-muted-foreground">Tap to review and sign</span></span></button>
      )}
      {guardian && <DailyCard learnerId={kid.learner.id} />}
      <FocusCard learnerId={kid.learner.id} guardian={guardian} />
      <AppSection title="Today">
        {!today.length ? <AppEmpty icon={<CalendarDays />} text="No classes today." /> : (
          <AppCard className="divide-y divide-border overflow-hidden">{today.map((s) => { const p = per(s.period); const on = !!p && p.start <= hhmm && hhmm < p.end; return (
            <div key={s.id} className={cn('flex items-center gap-3 px-3 py-2.5', on && 'bg-brand-soft')}>
              <div className="w-12 text-xs tabular-nums text-muted-foreground"><span className="font-semibold text-foreground">P{s.period}</span><br />{p?.start}</div>
              <div className="min-w-0 flex-1"><p className="truncate font-medium">{s.courseName}</p><p className="truncate text-xs text-muted-foreground">{s.staffName}</p></div>
              {on && <Badge variant="success">now</Badge>}
            </div>) })}</AppCard>
        )}
      </AppSection>
      <AppSection title="Coming up">
        {!(cal.data?.upcoming ?? []).length ? <AppEmpty icon={<CalendarRange />} text="Nothing scheduled." /> : (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">{cal.data!.upcoming.slice(0, 6).map((e) => (
            <div key={e.id} className="w-36 shrink-0 rounded-xl border border-border bg-card p-3 shadow-card">
              <p className="text-[11px] font-medium uppercase text-brand">{f.date(e.date + 'T12:00:00', { weekday: 'short', day: 'numeric', month: 'short' })}</p>
              <p className="mt-1 line-clamp-2 text-[13px] font-medium">{e.title}</p><p className="text-[11px] text-muted-foreground">{e.kind.toLowerCase()}</p>
            </div>))}</div>
        )}
      </AppSection>
      <AppSection title="Notices">
        {!(ann.data ?? []).length ? <AppEmpty icon={<Megaphone />} text="No notices." /> : (
          <AppCard className="divide-y divide-border">{ann.data!.slice(0, 4).map((a) => (
            <div key={a.id} className="px-3 py-2.5"><p className="flex items-center gap-2 text-sm font-medium">{!a.read && <span className="size-2 shrink-0 rounded-full bg-brand" />}<span className="truncate">{a.title}</span></p><p className="line-clamp-2 text-[13px] text-muted-foreground">{a.body}</p><p className="mt-1 text-[11px] text-muted-foreground">{f.date(a.createdAt, { day: 'numeric', month: 'short' })}</p></div>))}</AppCard>
        )}
      </AppSection>
    </div>
  )
}

const MOOD: Record<string, string> = { HAPPY: '😊', CALM: '🙂', TIRED: '😴', UPSET: '😢' }
/** Latest daily report (nursery to Grade 3). Hidden for older children. */
function DailyCard({ learnerId }: { learnerId: string }) {
  const f = useFormat()
  const q = useQuery({ queryKey: ['daily', 'child', learnerId], queryFn: () => api.get<{ logs: DailyLog[] }>(`/daily/child?learnerId=${learnerId}`), retry: false })
  const d = q.data?.logs[0]
  if (!d) return null
  return (
    <AppCard className="p-3">
      <div className="flex items-center gap-3"><span className="text-3xl">{MOOD[d.mood]}</span><div className="min-w-0 flex-1"><p className="text-[11px] text-muted-foreground">Daily report · {f.date(d.date, { weekday: 'short', day: 'numeric', month: 'short' })}</p><p className="truncate text-sm font-medium">{d.highlight || 'A good day at school'}</p></div></div>
      <p className="mt-1.5 text-xs text-muted-foreground">{d.meals.map((m) => `${m.meal.toLowerCase()}: ${m.ate.toLowerCase()}`).join(' · ')}{d.napMins !== null ? ` · nap ${d.napMins} min` : ''}</p>
    </AppCard>
  )
}

function DiaryTab({ learnerId, guardian }: { learnerId: string; guardian: boolean }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useDiary(guardian ? learnerId : undefined)
  const sign = useMutation({
    mutationFn: (id: string) => api.post(`/diary/${id}/ack`, { learnerId }),
    onSuccess: () => { toast('Signed.', 'success'); void qc.invalidateQueries({ queryKey: ['diary'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  if (!q.data) return <Skeleton className="h-96" />
  const list = q.data.entries.slice(0, 30)
  if (!list.length) return <AppEmpty icon={<NotebookPen />} text="No homework posted." />
  const open = list.filter((e) => !e.acked)
  return (
    <div className="space-y-2">
      {guardian && open.length > 1 && <button disabled={sign.isPending} onClick={async () => { for (const e of open) await sign.mutateAsync(e.id) }} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-semibold text-brand-foreground disabled:opacity-50"><FileSignature className="size-4" />Sign all {open.length}</button>}
      {list.map((e) => { const late = e.dueDate < new Date().toISOString().slice(0, 10); return (
        <AppCard key={e.id} className="p-3">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span className="font-medium text-brand">{e.course}</span><span className={cn(!late && 'text-foreground')}>due {f.date(e.dueDate, { weekday: 'short', day: 'numeric', month: 'short' })}</span></div>
          <p className="mt-0.5 font-medium">{e.title}</p>
          {e.details && <p className="line-clamp-3 text-[13px] text-muted-foreground">{e.details}</p>}
          {guardian && <div className="mt-2">{e.acked ? <span className="inline-flex items-center gap-1 text-xs font-medium text-success"><Check className="size-3.5" />Signed</span> : <button disabled={sign.isPending} onClick={() => sign.mutate(e.id)} className="rounded-lg border border-border-strong px-3 py-1.5 text-xs font-medium hover:bg-muted">Sign diary</button>}</div>}
        </AppCard>) })}
    </div>
  )
}

function FeesTab({ learnerId, pay }: { learnerId: string; pay: (i: InvoiceView) => void }) {
  const f = useFormat()
  const q = useInvoices()
  if (!q.data) return <Skeleton className="h-96" />
  const mine = q.data.filter((i) => i.learnerId === learnerId).sort((a, b) => (b.balance > 0 ? 1 : 0) - (a.balance > 0 ? 1 : 0) || a.dueDate.localeCompare(b.dueDate))
  const due = mine.reduce((a, i) => a + i.balance, 0)
  const next = mine.find((i) => i.balance > 0)
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-sidebar p-4 text-sidebar-strong ring-1 ring-sidebar-border shadow-card">
        <p className="text-xs text-sidebar-muted">Balance due</p><p className="text-3xl font-semibold tabular-nums">{f.money(due)}</p>
        {next ? <><p className="mt-1 text-xs text-sidebar-muted">{next.status === 'OVERDUE' ? 'Overdue since' : 'Next due'} {f.date(next.dueDate, { day: 'numeric', month: 'short' })} · {next.title}</p>
          <button onClick={() => pay(next)} className="mt-3 h-11 w-full rounded-lg bg-brand text-sm font-semibold text-brand-foreground">Pay {f.money(next.balance)}</button></>
          : <p className="mt-1 text-xs text-sidebar-muted">Everything is paid. Thank you.</p>}
      </div>
      <AppSection title="Invoices">
        {!mine.length ? <AppEmpty icon={<CreditCard />} text="No invoices." /> : <div className="space-y-2">{mine.map((i) => (
          <AppCard key={i.id} className="p-3">
            <div className="flex items-center justify-between gap-2"><p className="truncate text-sm font-medium">{i.title}</p><Badge variant={i.status === 'PAID' ? 'success' : i.status === 'OVERDUE' ? 'danger' : 'warning'}>{i.status.toLowerCase()}</Badge></div>
            <p className="text-xs text-muted-foreground">{i.number} · due {f.date(i.dueDate, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
            <Progress className="mt-2" value={(i.paid / Math.max(1, i.net)) * 100} tone={i.status === 'PAID' ? 'success' : 'warning'} />
            <div className="mt-1.5 flex items-center justify-between"><p className="text-xs tabular-nums">{f.money(i.paid)} of {f.money(i.net)}</p>{i.balance > 0 && <button onClick={() => pay(i)} className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-brand-foreground">Pay</button>}</div>
          </AppCard>))}</div>}
      </AppSection>
      <p className="text-center text-[11px] text-muted-foreground">Payments run in test mode. No money moves.</p>
    </div>
  )
}

function MoreTab({ guardian, kid, open }: { guardian: boolean; kid: LearnerSummary; open: (p: FamilyPanel) => void }) {
  const { me } = useSession()
  const school = me?.tenant?.type === 'SCHOOL'
  const early = school && kid.age < 9
  const groups: { title: string; items: { to: string; icon: React.ReactNode; label: string; hint?: string; show?: boolean }[] }[] = [
    { title: 'Learning', items: [
      { to: '/learn', icon: <MonitorPlay />, label: guardian ? 'Lessons and live classes' : 'My courses', hint: 'Lessons, quizzes and live classes' },
      { to: '/results', icon: <Award />, label: 'Results' },
      { to: '/calendar', icon: <CalendarRange />, label: 'Calendar and PTMs' },
    ] },
    { title: 'Early years', items: [
      { to: '/daily', icon: <Sun />, label: 'Daily reports', show: guardian && early },
    ] },
    { title: 'Safety and permissions', items: [
      { to: '/permissions', icon: <FileSignature />, label: 'Permission slips', show: guardian && school },
      { to: '/pickup', icon: <KeyRound />, label: 'Safe pick-up', show: guardian && school },
      { to: '/health', icon: <HeartPulse />, label: 'Health', show: guardian && school },
    ] },
    { title: 'Campus', items: [
      { to: '/meals', icon: <Utensils />, label: 'School meals', show: school },
      { to: '/library', icon: <Library />, label: 'Library' },
      { to: '/shop', icon: <ShoppingBag />, label: 'School shop', show: guardian && school },
    ] },
    { title: 'Records', items: [
      { to: guardian ? `/learners/${kid.learner.id}` : '/me', icon: <UserRound />, label: guardian ? `${kid.learner.firstName}’s profile` : 'My profile' },
      { to: '/wallet', icon: <BadgeCheck />, label: 'Certificates and IDs' },
    ] },
  ]
  return (
    <div className="space-y-5">
      <FamilyQuick guardian={guardian} kid={kid} open={open} />
      {groups.map((g) => { const items = g.items.filter((x) => x.show !== false); return !items.length ? null : (
        <AppSection key={g.title} title={g.title}><AppCard className="divide-y divide-border overflow-hidden">{items.map((x) => <LinkRow key={x.to} {...x} />)}</AppCard></AppSection>) })}
      <p className="text-center text-[11px] text-muted-foreground">These open the full site. Use the grid icon at the top to switch any time.</p>
    </div>
  )
}

type Focus = { focus: { courseId: string; topicId: string; subject: string; topic: string; pct: number; tips: string[] }[]; strengths: { subject: string; topic: string; pct: number }[]; warnings: { text: string }[] }
/** The top topics to work on, with a home tip and a five-question practice set right in the app. */
function FocusCard({ learnerId, guardian }: { learnerId: string; guardian: boolean }) {
  const q = useQuery({ queryKey: ['mastery', learnerId], queryFn: () => api.get<Focus>(`/mastery/${learnerId}`) })
  const [p, setP] = useState<Focus['focus'][number] | null>(null)
  const d = q.data
  if (!d) return null
  return (
    <AppSection title={guardian ? 'Where to focus' : 'Where to improve'} action={<Link to="/growth" className="text-xs font-medium text-brand">Full report</Link>}>
      {d.warnings[0] && <p className="mb-2 rounded-lg bg-warning/10 px-3 py-2 text-xs text-warning">{d.warnings[0].text}</p>}
      {!d.focus.length ? <AppEmpty icon={<Star />} text="No weak topics right now — great going!" /> : (
        <AppCard className="divide-y divide-border">{d.focus.slice(0, 2).map((f) => (
          <div key={f.topicId} className="p-3">
            <div className="flex items-center gap-2"><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{f.topic}</span><span className="text-xs text-muted-foreground">{f.subject} · {Math.round(f.pct)}%</span></span>
              <button onClick={() => setP(f)} className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-brand-foreground">Practise</button></div>
            <p className="mt-1.5 text-xs text-muted-foreground">{f.tips[0]}</p>
          </div>))}</AppCard>
      )}
      {d.strengths[0] && <p className="mt-2 text-xs text-muted-foreground">Strongest: <span className="font-medium text-success">{d.strengths[0].topic}</span> ({d.strengths[0].subject})</p>}
      {p && <PracticeDialog learnerId={learnerId} courseId={p.courseId} topicId={p.topicId} topic={p.topic} onClose={() => setP(null)} />}
    </AppSection>
  )
}
