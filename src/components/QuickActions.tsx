// Home-screen shortcuts for the student, parent and teacher apps: one tap to the things people do every day,
// plus a live bus card so tracking is never more than a glance away.
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { BookOpen, Bus, HandCoins, Receipt, Users, CalendarDays, ChevronRight, ClipboardCheck, ClipboardList, FileBadge, Fingerprint, GraduationCap, MessageSquare, NotebookPen, ScrollText, Ticket, Trophy, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { busStatus, useBus } from '@/lib/busLive'
import { cn } from '@/lib/utils'
import type { BusRoute } from '@/types'

export interface QuickAction { to: string; label: string; icon: ReactNode; tone: 'blue' | 'green' | 'amber' | 'rose' | 'violet' | 'teal' | 'sky' | 'orange'; badge?: string | number }
const TONES: Record<QuickAction['tone'], string> = {
  blue: 'bg-blue-500/12 text-blue-600 dark:text-blue-400', green: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
  amber: 'bg-amber-500/15 text-amber-600 dark:text-amber-400', rose: 'bg-rose-500/12 text-rose-600 dark:text-rose-400',
  violet: 'bg-violet-500/12 text-violet-600 dark:text-violet-400', teal: 'bg-teal-500/12 text-teal-600 dark:text-teal-400',
  sky: 'bg-sky-500/12 text-sky-600 dark:text-sky-400', orange: 'bg-orange-500/12 text-orange-600 dark:text-orange-400',
}

/** A grid of big, labelled shortcut tiles — four across on a phone. */
export function QuickActions({ items, className }: { items: QuickAction[]; className?: string }) {
  return (
    <nav aria-label="Shortcuts" className={cn('mb-5 grid grid-cols-4 gap-x-2 gap-y-3 rounded-3xl border border-border bg-card p-3 shadow-card sm:grid-cols-8 sm:p-4', className)}>
      {items.map((a) => (
        <Link key={a.to + a.label} to={a.to} className="group flex flex-col items-center gap-1.5 rounded-2xl p-1 text-center outline-none focus-visible:ring-2 focus-visible:ring-brand">
          <span className={cn('relative grid size-12 place-items-center rounded-2xl transition-transform group-hover:scale-105 group-active:scale-95 [&_svg]:size-[22px]', TONES[a.tone])}>
            {a.icon}
            {a.badge ? <span className="absolute -end-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white ring-2 ring-card">{a.badge}</span> : null}
          </span>
          <span className="line-clamp-2 text-[11.5px] font-medium leading-tight text-foreground">{a.label}</span>
        </Link>
      ))}
    </nav>
  )
}

type RouteRow = BusRoute & { riderCount: number; riderList: { learnerId: string; name: string; stop: number }[] }

/** Live bus status for the home screen. Families see their child’s bus; staff see how many buses are on the road. */
export function HomeBusCard({ learnerId, fleet }: { learnerId?: string; fleet?: boolean }) {
  const q = useQuery({ queryKey: ['bus-routes'], queryFn: () => api.get<RouteRow[]>('/transport/routes'), staleTime: 60_000 })
  if (!q.data?.length) return null
  if (fleet) return <FleetSummary routes={q.data} />
  const route = q.data.find((r) => !learnerId || r.riderList.some((x) => x.learnerId === learnerId))
  const rider = route?.riderList.find((x) => !learnerId || x.learnerId === learnerId)
  if (!route || !rider) return null
  return <BusLine route={route} stop={rider.stop} name={rider.name.split(' ')[0]} />
}

function BusLine({ route, stop, name }: { route: BusRoute; stop: number; name: string }) {
  const s = useBus(route)
  const st = busStatus(route, s, stop)
  return (
    <Link to="/transport" className="mb-5 flex items-center gap-3 rounded-3xl border border-border bg-card p-3 shadow-card transition hover:border-border-strong">
      <span className={cn('relative grid size-12 shrink-0 place-items-center rounded-2xl text-white', st.tone === 'success' ? 'bg-success' : st.tone === 'warning' ? 'bg-warning' : 'bg-brand')}>
        <Bus className="size-6" /><span className="absolute -end-0.5 -top-0.5 size-3 animate-pulse rounded-full bg-white ring-2 ring-card" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{name}’s bus · live</p>
        <p className="truncate text-[15px] font-semibold leading-tight">{st.title}</p>
        <div className="mt-1 flex items-center gap-2"><div className="h-1 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-brand transition-[width] duration-1000" style={{ width: `${Math.round(s.progress * 100)}%` }} /></div><span className="shrink-0 text-[11px] text-muted-foreground">{st.sub}</span></div>
      </div>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  )
}

function FleetSummary({ routes }: { routes: BusRoute[] }) {
  return (
    <Link to="/transport" className="mb-5 flex items-center gap-3 rounded-3xl border border-border bg-card p-3 shadow-card transition hover:border-border-strong">
      <span className="relative grid size-12 shrink-0 place-items-center rounded-2xl bg-brand text-white"><Bus className="size-6" /><span className="absolute -end-0.5 -top-0.5 size-3 animate-pulse rounded-full bg-white ring-2 ring-card" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">School buses · live</p>
        <div className="mt-1 flex flex-wrap gap-1.5">{routes.map((r) => <FleetPill key={r.id} r={r} />)}</div>
      </div>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  )
}
function FleetPill({ r }: { r: BusRoute }) {
  const s = useBus(r)
  return <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', s.status === 'ARRIVED' ? 'bg-success/12 text-success' : 'bg-brand-soft text-brand')}>{r.name.split(' —')[0]} · {s.status === 'ARRIVED' ? 'at school' : busStatus(r, s).sub}</span>
}

/** Ready-made shortcut sets for each app. */
export function ParentShortcuts() {
  return <QuickActions items={[
    { to: '/transport', label: 'Track bus', icon: <Bus />, tone: 'amber' }, { to: '/fees', label: 'Pay fees', icon: <Wallet />, tone: 'green' },
    { to: '/diary', label: 'Homework', icon: <NotebookPen />, tone: 'blue' }, { to: '/results', label: 'Results', icon: <Trophy />, tone: 'violet' },
    { to: '/communication', label: 'Message teacher', icon: <MessageSquare />, tone: 'sky' }, { to: '/calendar', label: 'Calendar & PTM', icon: <CalendarDays />, tone: 'rose' },
    { to: '/permissions', label: 'Leave & slips', icon: <ClipboardList />, tone: 'teal' }, { to: '/wallet', label: 'Certificates', icon: <FileBadge />, tone: 'orange' },
  ]} />
}
export function StudentShortcuts() {
  return <QuickActions items={[
    { to: '/timetable', label: 'Timetable', icon: <CalendarDays />, tone: 'blue' }, { to: '/diary', label: 'Homework', icon: <NotebookPen />, tone: 'amber' },
    { to: '/learn', label: 'My courses', icon: <BookOpen />, tone: 'violet' }, { to: '/results', label: 'Results', icon: <Trophy />, tone: 'green' },
    { to: '/transport', label: 'My bus', icon: <Bus />, tone: 'orange' }, { to: '/exam-services', label: 'Hall ticket', icon: <Ticket />, tone: 'rose' },
    { to: '/fees', label: 'Fees', icon: <Wallet />, tone: 'teal' }, { to: '/communication', label: 'Messages', icon: <MessageSquare />, tone: 'sky' },
  ]} />
}
export function TeacherShortcuts() {
  return <QuickActions items={[
    { to: '/attendance', label: 'Take attendance', icon: <ClipboardCheck />, tone: 'green' }, { to: '/diary', label: 'Set homework', icon: <NotebookPen />, tone: 'amber' },
    { to: '/exams', label: 'Enter marks', icon: <GraduationCap />, tone: 'violet' }, { to: '/timetable', label: 'Timetable', icon: <CalendarDays />, tone: 'blue' },
    { to: '/lesson-plans', label: 'Lesson plans', icon: <ScrollText />, tone: 'teal' }, { to: '/communication', label: 'Messages', icon: <MessageSquare />, tone: 'sky' },
    { to: '/hr/attendance', label: 'My attendance', icon: <Fingerprint />, tone: 'rose' }, { to: '/transport', label: 'Bus tracking', icon: <Bus />, tone: 'orange' },
  ]} />
}
export function AdminShortcuts() {
  return <QuickActions items={[
    { to: '/fees/counter', label: 'Collect fees', icon: <HandCoins />, tone: 'green' }, { to: '/attendance', label: 'Attendance', icon: <ClipboardCheck />, tone: 'blue' },
    { to: '/learners', label: 'Students', icon: <Users />, tone: 'violet' }, { to: '/exams', label: 'Exams', icon: <GraduationCap />, tone: 'rose' },
    { to: '/transport', label: 'Buses', icon: <Bus />, tone: 'amber' }, { to: '/certificates', label: 'TC & certificates', icon: <FileBadge />, tone: 'teal' },
    { to: '/expenses', label: 'Expenses', icon: <Receipt />, tone: 'orange' }, { to: '/communication', label: 'Messages', icon: <MessageSquare />, tone: 'sky' },
  ]} />
}
