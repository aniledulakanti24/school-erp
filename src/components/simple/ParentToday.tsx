import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, BookOpen, Bus, CalendarClock, CheckCircle2, CircleDashed, FileSignature, Images, NotebookPen, Sparkles, Star, TrendingUp, Wallet, XCircle } from 'lucide-react'
import { api } from '@/lib/api'
import type { InvoiceView, LearnerSummary } from '@/lib/apiTypes'
import { useFormat } from '@/lib/session'
import { cn, isoDate } from '@/lib/utils'
import { useSimple } from '@/i18n/simple'
import type { CalendarEvent, HomeworkEntry } from '@/types'
import { useToast } from '@/components/ui'
import { ReadAloud } from './ReadAloud'

type Tone = 'ok' | 'todo' | 'alert' | 'info'
const TONE: Record<Tone, { box: string; text: string }> = {
  ok: { box: 'border-success/30 bg-success/10', text: 'text-success' },
  todo: { box: 'border-warning/40 bg-warning/12', text: 'text-warning' },
  alert: { box: 'border-danger/40 bg-danger/10', text: 'text-danger' },
  info: { box: 'border-border bg-card', text: 'text-foreground' },
}
export type ParentActions = { pay: (inv: InvoiceView) => void; homework: () => void; fees: () => void; bus: () => void; photos: () => void; progress: () => void; absence: () => void; practise: (f: { courseId: string; topicId: string; topic: string }) => void; meeting?: () => void }
type Mastery = { focus: { courseId: string; topicId: string; topic: string; subject: string }[]; strengths: { topic: string }[]; pendingReview?: boolean }

/**
 * The simple parent screen: what happened today as traffic-light cards (green fine, yellow do something, red urgent),
 * each with one big button, then big picture tiles for everything else. Read-aloud speaks the same sentences.
 */
export function ParentToday({ kid, on }: { kid: LearnerSummary; on: ParentActions }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const { s } = useSimple()
  const id = kid.learner.id
  const name = kid.learner.firstName
  const inv = useQuery({ queryKey: ['invoices', 'app'], queryFn: () => api.get<InvoiceView[]>('/fees/invoices') })
  const diary = useQuery({ queryKey: ['diary', 'app', id], queryFn: () => api.get<{ entries: (HomeworkEntry & { acked?: boolean })[] }>(`/diary?learnerId=${id}`) })
  const m = useQuery({ queryKey: ['mastery', id], queryFn: () => api.get<Mastery>(`/mastery/${id}`) })
  const cal = useQuery({ queryKey: ['calendar-upcoming'], queryFn: () => api.get<{ upcoming: CalendarEvent[] }>('/calendar') })
  const sign = useMutation({
    mutationFn: async (ids: string[]) => { for (const e of ids) await api.post(`/diary/${e}/ack`, { learnerId: id }) },
    onSuccess: () => { toast(s('hwDone'), 'success'); void qc.invalidateQueries({ queryKey: ['diary'] }) },
  })

  const today = isoDate(new Date())
  const mark = kid.attendance.recent.find((r) => r.date === today)?.status
  const mine = (inv.data ?? []).filter((i) => i.learnerId === id && i.balance > 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  const due = mine.reduce((a, i) => a + i.balance, 0)
  const late = mine.some((i) => i.status === 'OVERDUE')
  const unsigned = (diary.data?.entries ?? []).filter((e) => !e.acked)
  const focus = m.data?.focus[0]
  const strength = m.data?.strengths[0]
  const ptm = (cal.data?.upcoming ?? []).find((e) => e.kind === 'PTM' && e.date <= isoDate(new Date(Date.now() + 14 * 86400_000)))

  const cards: { key: string; tone: Tone; icon: React.ReactNode; text: string; sub?: string; action?: { label: string; run: () => void; busy?: boolean } }[] = []
  cards.push(mark === 'A' ? { key: 'att', tone: 'alert', icon: <XCircle />, text: s('absent', { name }) }
    : mark === 'L' ? { key: 'att', tone: 'todo', icon: <AlertCircle />, text: s('late', { name }) }
    : mark ? { key: 'att', tone: 'ok', icon: <CheckCircle2 />, text: s('inSchool', { name }) }
    : !kid.today.length ? { key: 'att', tone: 'info', icon: <CircleDashed />, text: s('noSchool') }
    : { key: 'att', tone: 'info', icon: <CircleDashed />, text: s('notMarked'), sub: s('classesToday', { n: kid.today.length }) })
  if (inv.data) cards.push(due > 0
    ? { key: 'fees', tone: late ? 'alert' : 'todo', icon: <Wallet />, text: s(late ? 'feesOverdue' : 'feesDue', { amount: f.money(due) }), sub: mine[0] ? f.date(mine[0].dueDate, { day: 'numeric', month: 'long' }) : undefined, action: { label: s('payNow'), run: () => on.pay(mine[0]) } }
    : { key: 'fees', tone: 'ok', icon: <Wallet />, text: s('feesPaid') })
  if (unsigned.length) cards.push({ key: 'hw', tone: 'todo', icon: <FileSignature />, text: s('hwSign', { n: unsigned.length }), sub: unsigned.slice(0, 2).map((e) => e.title).join(' · '), action: { label: s('signAll'), run: () => sign.mutate(unsigned.map((e) => e.id)), busy: sign.isPending } })
  if (focus) cards.push({ key: 'focus', tone: 'info', icon: <Sparkles />, text: s('workOn', { topic: focus.topic.replace(/\s*\(.*\)/, '') }), sub: focus.subject, action: { label: s('start'), run: () => on.practise(focus) } })
  if (strength) cards.push({ key: 'good', tone: 'ok', icon: <Star />, text: s('goodAt', { topic: strength.topic.replace(/\s*\(.*\)/, '') }) })
  if (ptm) cards.push({ key: 'ptm', tone: 'info', icon: <CalendarClock />, text: s('meeting', { date: f.date(ptm.date, { day: 'numeric', month: 'long' }) }), action: on.meeting ? { label: s('book'), run: on.meeting } : undefined })

  const tiles: { label: string; icon: React.ReactNode; run: () => void; badge?: number; tone: string }[] = [
    { label: s('homework'), icon: <NotebookPen />, run: on.homework, badge: unsigned.length, tone: 'bg-info/10 text-info' },
    { label: s('fees'), icon: <Wallet />, run: on.fees, badge: mine.length, tone: 'bg-warning/12 text-warning' },
    { label: s('progress'), icon: <TrendingUp />, run: on.progress, tone: 'bg-success/10 text-success' },
    { label: s('bus'), icon: <Bus />, run: on.bus, tone: 'bg-brand-soft text-brand' },
    { label: s('photos'), icon: <Images />, run: on.photos, tone: 'bg-pink-500/10 text-pink-600 dark:text-pink-300' },
    { label: s('absence'), icon: <BookOpen />, run: on.absence, tone: 'bg-muted text-foreground' },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-lg font-semibold">{s('today')} · {f.date(today, { weekday: 'long', day: 'numeric', month: 'short' })}</p>
        <ReadAloud lines={cards.map((c) => c.text + (c.sub ? `, ${c.sub}` : ''))} />
      </div>
      <ul className="space-y-2.5">{cards.map((c) => (
        <li key={c.key} className={cn('rounded-2xl border p-3.5', TONE[c.tone].box)}>
          <div className="flex items-center gap-3">
            <span className={cn('[&_svg]:size-7', TONE[c.tone].text)}>{c.icon}</span>
            <div className="min-w-0 flex-1"><p className={cn('text-[16px] font-semibold leading-snug', TONE[c.tone].text)}>{c.text}</p>{c.sub && <p className="truncate text-[13px] text-muted-foreground">{c.sub}</p>}</div>
          </div>
          {c.action && <button onClick={c.action.run} disabled={c.action.busy} className="mt-3 h-12 w-full rounded-xl bg-brand text-[15px] font-semibold text-brand-foreground disabled:opacity-60">{c.action.label}</button>}
        </li>))}</ul>
      <div className="grid grid-cols-3 gap-2.5">{tiles.map((t) => (
        <button key={t.label} onClick={t.run} className="relative flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card p-2 text-center shadow-card">
          <span className={cn('flex size-12 items-center justify-center rounded-2xl [&_svg]:size-6', t.tone)}>{t.icon}</span>
          <span className="text-[13px] font-semibold leading-tight">{t.label}</span>
          {!!t.badge && <span className="absolute end-2 top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-semibold text-white">{t.badge}</span>}
        </button>))}</div>
    </div>
  )
}
