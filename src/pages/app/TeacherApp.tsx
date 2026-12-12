// Teacher phone app: the day at a glance, one-tap attendance, set homework, messages.
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, Check, CheckCircle2, ClipboardCheck, Home, MessageSquare, MoreHorizontal, NotebookPen, PencilLine, RotateCcw, Send } from 'lucide-react'
import { api } from '@/lib/api'
import type { FacultyDashboard, LmsSummary } from '@/lib/apiTypes'
import { errorMessage } from '@/lib/queries'
import { useFormat, useSession } from '@/lib/session'
import { cn, isoDate } from '@/lib/utils'
import type { AttendanceStatus, HomeworkEntry, Learner, Section } from '@/types'
import { Badge, Skeleton, useToast } from '@/components/ui'
import { AppCard, AppEmpty, AppFrame, AppSection, AppStat, InboxTab, ThreadSheet, useThreads, type AppTab } from './shared'
import { TeacherMoreTab, TeacherPanel } from './TeacherMore'

type Tab = 'today' | 'attendance' | 'homework' | 'inbox' | 'more'
type Overview = { date: string; isWorkingDay: boolean; sections: { sectionId: string; sectionName: string; strength: number; marked: boolean; present: number; absent: number; isClassTeacher: boolean }[] }

export default function TeacherApp() {
  const [tab, setTab] = useState<Tab>('today')
  const [section, setSection] = useState<string | null>(null)
  const [thread, setThread] = useState<string | null>(null)
  const [panel, setPanel] = useState<Parameters<typeof TeacherPanel>[0]['panel']>(null)
  const pendingMarks = useQuery({ queryKey: ['exams'], queryFn: () => api.get<{ myPending: unknown[] }>('/exams') })
  const threads = useThreads()
  const ov = useOverview()
  const unmarked = (ov.data?.sections ?? []).filter((s) => s.isClassTeacher && !s.marked).length
  const tabs: AppTab<Tab>[] = [
    { id: 'today', label: 'Today', icon: <Home /> },
    { id: 'attendance', label: 'Attendance', icon: <ClipboardCheck />, badge: unmarked },
    { id: 'homework', label: 'Homework', icon: <NotebookPen /> },
    { id: 'inbox', label: 'Inbox', icon: <MessageSquare />, badge: (threads.data ?? []).reduce((a, t) => a + t.unread, 0) },
    { id: 'more', label: 'More', icon: <MoreHorizontal />, badge: pendingMarks.data?.myPending.length },
  ]
  const mark = (id: string) => { setSection(id); setTab('attendance') }
  return (
    <AppFrame tabs={tabs} tab={tab} onTab={setTab} overlay={<>{thread && <ThreadSheet id={thread} onClose={() => setThread(null)} />}<TeacherPanel panel={panel} onClose={() => setPanel(null)} /></>}>
      {tab === 'today' ? <TodayTab mark={mark} go={setTab} /> : tab === 'attendance' ? <AttendanceTab section={section} setSection={setSection} /> : tab === 'homework' ? <HomeworkTab /> : tab === 'more' ? <TeacherMoreTab open={setPanel} /> : <InboxTab open={setThread} />}
    </AppFrame>
  )
}

const useOverview = () => useQuery({ queryKey: ['attendance-overview', 'app'], queryFn: () => api.get<Overview>('/attendance/overview') })

function TodayTab({ mark, go }: { mark: (id: string) => void; go: (t: Tab) => void }) {
  const f = useFormat()
  const { me } = useSession()
  const dash = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<FacultyDashboard>('/dashboard') })
  const lms = useQuery({ queryKey: ['lms-summary'], queryFn: () => api.get<LmsSummary>('/lms/summary') })
  const ov = useOverview()
  const d = dash.data?.kind === 'faculty' ? dash.data : null
  if (!d) return <Skeleton className="h-96" />
  const now = new Date(); const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const per = (n: number) => me?.periods?.find((p) => p.no === n)
  const classes = [...d.classes].sort((a, b) => a.period - b.period)
  const mine = (ov.data?.sections ?? []).filter((s) => s.isClassTeacher)
  const toGrade = lms.data?.kind === 'teacher' ? lms.data.toGrade : null
  return (
    <div className="space-y-5">
      <p className="text-xs text-muted-foreground">{f.date(now.toISOString(), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <div className="grid grid-cols-3 gap-2">
        <AppStat label="Classes" value={classes.length} hint="today" />
        <AppStat label="Registers" value={`${mine.filter((s) => s.marked).length}/${mine.length}`} hint="marked" tone={mine.some((s) => !s.marked) ? 'warning' : 'success'} onClick={() => go('attendance')} />
        <AppStat label="To grade" value={toGrade ?? '—'} hint="submissions" tone={toGrade ? 'info' : 'brand'} />
      </div>
      {mine.length > 0 && <AppSection title="My class registers">
        <AppCard className="divide-y divide-border">{mine.map((s) => (
          <div key={s.sectionId} className="flex items-center gap-3 px-3 py-3">
            <span className={cn('flex size-9 items-center justify-center rounded-lg', s.marked ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning')}>{s.marked ? <CheckCircle2 className="size-5" /> : <ClipboardCheck className="size-5" />}</span>
            <div className="min-w-0 flex-1"><p className="font-medium">{s.sectionName}</p><p className="text-xs text-muted-foreground">{s.marked ? `${s.present} present · ${s.absent} absent` : `${s.strength} learners · not marked yet`}</p></div>
            <button onClick={() => mark(s.sectionId)} className={cn('rounded-lg px-3 py-2 text-[13px] font-medium', s.marked ? 'border border-border-strong' : 'bg-brand text-brand-foreground')}>{s.marked ? 'Edit' : 'Mark'}</button>
          </div>))}</AppCard>
      </AppSection>}
      <AppSection title="Today’s classes">
        {!classes.length ? <AppEmpty icon={<CalendarDays />} text="No classes today." /> : (
          <AppCard className="divide-y divide-border overflow-hidden">{classes.map((s) => { const p = per(s.period); const on = !!p && p.start <= hhmm && hhmm < p.end; const done = !!p && p.end <= hhmm; return (
            <div key={s.id} className={cn('flex items-center gap-3 px-3 py-2.5', on && 'bg-brand-soft', done && 'opacity-60')}>
              <div className="w-12 text-xs tabular-nums text-muted-foreground"><span className="font-semibold text-foreground">P{s.period}</span><br />{p?.start}</div>
              <div className="min-w-0 flex-1"><p className="truncate font-medium">{s.sectionName} · {s.courseName}</p><p className="truncate text-xs text-muted-foreground">{s.room}</p></div>
              {on && <Badge variant="success">now</Badge>}
            </div>) })}</AppCard>
        )}
      </AppSection>
      {d.lowAttendance.length > 0 && <AppSection title="Low attendance">
        <AppCard className="divide-y divide-border">{d.lowAttendance.slice(0, 5).map((l) => (
          <div key={l.id} className="flex items-center gap-3 px-3 py-2.5 text-sm"><span className="min-w-0 flex-1 truncate">{l.firstName} {l.lastName} <span className="text-muted-foreground">· {l.sectionName}</span></span><Badge variant="danger">{l.attendancePct}%</Badge></div>))}</AppCard>
      </AppSection>}
    </div>
  )
}

const CYCLE: AttendanceStatus[] = ['P', 'A', 'L', 'E']
const TONE: Record<AttendanceStatus, string> = { P: 'border-border bg-card', A: 'border-danger bg-danger/10 text-danger', L: 'border-warning bg-warning/10 text-warning', E: 'border-info bg-info/10 text-info' }
const LABEL: Record<AttendanceStatus, string> = { P: 'Present', A: 'Absent', L: 'Late', E: 'Excused' }

/** Everyone starts present; tap a learner to cycle absent → late → excused. One button saves and alerts parents of absentees. */
function AttendanceTab({ section, setSection }: { section: string | null; setSection: (s: string) => void }) {
  const ov = useOverview()
  const list = ov.data?.sections ?? []
  const current = section ?? list.find((s) => s.isClassTeacher && !s.marked)?.sectionId ?? list.find((s) => s.isClassTeacher)?.sectionId ?? list[0]?.sectionId
  if (!ov.data) return <Skeleton className="h-96" />
  if (!current) return <AppEmpty icon={<ClipboardCheck />} text="You have no classes to mark." />
  if (!ov.data.isWorkingDay) return <AppEmpty icon={<CalendarDays />} text="Today is not a working day." />
  return (
    <div className="space-y-3">
      <select aria-label="Class" value={current} onChange={(e) => setSection(e.target.value)} className="h-11 w-full rounded-lg border border-border-strong bg-card px-3 text-sm font-medium">
        {list.map((s) => <option key={s.sectionId} value={s.sectionId}>{s.sectionName}{s.isClassTeacher ? ' (my class)' : ''}{s.marked ? ' ✓' : ''}</option>)}
      </select>
      <Register key={current} sectionId={current} />
    </div>
  )
}

function Register({ sectionId }: { sectionId: string }) {
  const qc = useQueryClient()
  const toast = useToast()
  const date = isoDate(new Date())
  const q = useQuery({ queryKey: ['attendance-sheet', sectionId, date], queryFn: () => api.get<{ section: Section; learners: Learner[]; sheet: { marks: Record<string, AttendanceStatus> } | null }>(`/attendance/sheet?sectionId=${sectionId}&date=${date}`) })
  const [edits, setEdits] = useState<Record<string, AttendanceStatus>>({})
  const notes = useQuery({ queryKey: ['absence-notes', sectionId], queryFn: () => api.get<{ learnerId: string; from: string; to: string; reason: string }[]>(`/absence-notes?sectionId=${sectionId}`) })
  const excused = useMemo(() => new Map((notes.data ?? []).filter((n) => n.from <= date && n.to >= date).map((n) => [n.learnerId, n.reason])), [notes.data, date])
  const base = useMemo(() => Object.fromEntries((q.data?.learners ?? []).map((l) => [l.id, q.data?.sheet?.marks[l.id] ?? (excused.has(l.id) ? 'E' : 'P')])) as Record<string, AttendanceStatus>, [q.data, excused])
  const marks = { ...base, ...edits }
  const save = useMutation({
    mutationFn: () => api.put<{ ok: boolean; notifiedGuardians?: number; queued?: boolean }>('/attendance/sheet', { sectionId, date, marks }),
    onSuccess: (r) => {
      setEdits({})
      toast(r && 'notifiedGuardians' in r ? `Saved. ${r.notifiedGuardians ? `${r.notifiedGuardians} parent${r.notifiedGuardians === 1 ? '' : 's'} alerted by SMS.` : 'No new absences.'}` : 'Saved offline — it will be sent when you reconnect.', 'success')
      void qc.invalidateQueries({ queryKey: ['attendance-overview'] }); void qc.invalidateQueries({ queryKey: ['attendance-sheet', sectionId] }); void qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  if (!q.data) return <Skeleton className="h-96" />
  const counts = CYCLE.map((s) => ({ s, n: Object.values(marks).filter((m) => m === s).length }))
  const dirty = Object.keys(edits).length > 0 || !q.data.sheet
  return (
    <>
      <div className="flex items-center gap-2 text-xs">
        {counts.map(({ s, n }) => <span key={s} className={cn('rounded-full border px-2 py-0.5 font-medium tabular-nums', TONE[s])}>{LABEL[s]} {n}</span>)}
        <button onClick={() => setEdits(Object.fromEntries(q.data!.learners.map((l) => [l.id, 'P' as const])))} className="ms-auto flex items-center gap-1 text-muted-foreground"><RotateCcw className="size-3.5" />All present</button>
      </div>
      <p className="text-xs text-muted-foreground">{q.data.sheet ? 'Already marked today — tap to change.' : 'Everyone is marked present. Tap anyone who is absent, late or excused.'}{excused.size > 0 && !q.data.sheet ? ` ${excused.size} pre-marked excused from parents’ absence notes.` : ''}</p>
      <div className="grid grid-cols-2 gap-2">
        {q.data.learners.map((l) => { const m = marks[l.id]; return (
          <button key={l.id} onClick={() => setEdits((e) => ({ ...e, [l.id]: CYCLE[(CYCLE.indexOf(m) + 1) % CYCLE.length] }))} aria-label={`${l.firstName} ${l.lastName}: ${LABEL[m]}`}
            className={cn('flex min-h-14 items-center gap-2 rounded-xl border px-2.5 py-2 text-start transition-colors', TONE[m])}>
            <span className="w-6 text-xs font-semibold tabular-nums text-muted-foreground">{l.rollNo}</span>
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{l.firstName} {l.lastName[0]}.</span>
            <span className="text-xs font-bold">{m === 'P' ? <Check className="size-4 text-success" /> : m}</span>
          </button>) })}
      </div>
      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] lg:bottom-0 -mx-4 bg-background/95 px-4 pb-1 pt-2 backdrop-blur">
        <button disabled={!dirty || save.isPending} onClick={() => save.mutate()} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-[15px] font-semibold text-brand-foreground disabled:opacity-50">
          <CheckCircle2 className="size-5" />{save.isPending ? 'Saving…' : dirty ? `Save register · ${counts[1].n} absent` : 'Saved'}
        </button>
      </div>
    </>
  )
}

type DiaryTeacher = { sections: { id: string; name: string }[]; courses: { id: string; name?: string }[]; sectionId: string; classSize: number; entries: (HomeworkEntry & { course?: string; ackCount: number })[] }
function HomeworkTab() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [sec, setSec] = useState<string | undefined>()
  const q = useQuery({ queryKey: ['diary', 'teacher', sec], queryFn: () => api.get<DiaryTeacher>(`/diary${sec ? `?sectionId=${sec}` : ''}`), placeholderData: (p) => p })
  const tomorrow = isoDate(new Date(Date.now() + 86400_000))
  const [form, setForm] = useState({ courseId: '', title: '', details: '', dueDate: tomorrow })
  const post = useMutation({
    mutationFn: () => api.post('/diary', { sectionId: q.data!.sectionId, courseId: form.courseId || q.data!.courses[0]?.id, title: form.title, details: form.details, dueDate: form.dueDate }),
    onSuccess: () => { toast('Homework posted to parents and learners.', 'success'); setForm({ courseId: form.courseId, title: '', details: '', dueDate: tomorrow }); void qc.invalidateQueries({ queryKey: ['diary'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  if (!q.data) return <Skeleton className="h-96" />
  const d = q.data
  const input = 'h-11 w-full rounded-lg border border-border-strong bg-card px-3 text-sm'
  return (
    <div className="space-y-5">
      <AppSection title="Set homework">
        <AppCard className="space-y-2 p-3">
          <div className="grid grid-cols-2 gap-2">
            <select aria-label="Class" className={input} value={d.sectionId} onChange={(e) => { setSec(e.target.value); setForm((x) => ({ ...x, courseId: '' })) }}>{d.sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            <select aria-label="Subject" className={input} value={form.courseId || d.courses[0]?.id} onChange={(e) => setForm({ ...form, courseId: e.target.value })}>{d.courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </div>
          <input aria-label="Title" className={input} placeholder="What to do, e.g. Exercise 4.2, Q1–10" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <textarea aria-label="Details" rows={2} className="w-full rounded-lg border border-border-strong bg-card px-3 py-2 text-sm" placeholder="Details (optional)" value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} />
          <div className="flex items-center gap-2">
            <label className="flex flex-1 items-center gap-2 text-xs text-muted-foreground">Due<input type="date" min={isoDate(new Date())} className={cn(input, 'flex-1')} value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></label>
            <button disabled={!form.title.trim() || !d.courses.length || post.isPending} onClick={() => post.mutate()} className="flex h-11 items-center gap-1.5 rounded-lg bg-brand px-4 text-sm font-semibold text-brand-foreground disabled:opacity-50"><Send className="size-4" />Post</button>
          </div>
          {!d.courses.length && <p className="text-xs text-warning">You don’t teach a subject in this class.</p>}
        </AppCard>
      </AppSection>
      <AppSection title={`Recent · ${d.sections.find((s) => s.id === d.sectionId)?.name ?? ''}`}>
        {!d.entries.length ? <AppEmpty icon={<PencilLine />} text="No homework posted yet." /> : (
          <div className="space-y-2">{d.entries.slice(0, 12).map((e) => (
            <AppCard key={e.id} className="p-3">
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span>{e.course}</span><span>due {f.date(e.dueDate, { day: 'numeric', month: 'short' })}</span></div>
              <p className="font-medium">{e.title}</p>
              <div className="mt-1.5 flex items-center gap-2"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full bg-success" style={{ width: `${Math.round((e.ackCount / Math.max(1, d.classSize)) * 100)}%` }} /></div><span className="text-[11px] tabular-nums text-muted-foreground">{e.ackCount}/{d.classSize} parents signed</span></div>
            </AppCard>))}</div>
        )}
      </AppSection>
    </div>
  )
}
