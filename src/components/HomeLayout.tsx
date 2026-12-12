import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { BookOpen, CalendarCheck, Mail, ShieldCheck, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import { useTranslation } from 'react-i18next'
import { Avatar } from './ui'
import { Illustration, type IllustrationKind } from './Illustration'

/** Soft welcome banner with one of our illustrations, as the top of every home page. */
export function WelcomeBanner({ title, message, kind, children }: { title: ReactNode; message: ReactNode; kind: IllustrationKind; children?: ReactNode }) {
  return (
    <section className="mb-5 flex items-center gap-4 overflow-hidden rounded-3xl bg-coral-soft px-6 py-5 sm:px-8">
      <div className="min-w-0 flex-1">
        <h2 className="text-xl font-semibold text-coral sm:text-2xl">{title}</h2>
        <div className="mt-1.5 max-w-lg text-[14px] leading-relaxed text-foreground/80">{message}</div>
        {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
      </div>
      <Illustration kind={kind} className="hidden h-36 shrink-0 sm:block" />
    </section>
  )
}

export type AsideProgress = { label: string; sub?: string; pct: number | null; tag?: string }
type Note = { id: string; category: string; title: string; at: string; to: string; urgent?: boolean }
const ICON: Record<string, ReactNode> = { attendance: <CalendarCheck />, fees: <Wallet />, academic: <BookOpen />, messages: <Mail />, admin: <ShieldCheck /> }

/** Right-hand panel on home pages (wide screens): who you are, progress bars, and upcoming reminders. */
export function HomeAside({ name, role, photo, progress, progressTitle = 'Progress', switcher }: { name: string; role: string; photo?: string; progress: AsideProgress[]; progressTitle?: string; switcher?: ReactNode }) {
  const f = useFormat()
  const { user } = useMe()
  const { t } = useTranslation()
  const notes = useQuery({ queryKey: ['notifications'], queryFn: () => api.get<{ items: Note[] }>('/notifications'), enabled: user.role !== 'SUPER_ADMIN' })
  return (
    <aside className="hidden xl:block">
      <div className="sticky top-16 space-y-5 rounded-3xl border border-border/70 bg-card p-5 shadow-card">
        <div className="flex flex-col items-center text-center">
          {switcher ?? <div className="rounded-full border-2 border-dashed border-brand/30 p-1.5">{photo ? <img src={photo} alt="" className="size-20 rounded-full object-cover" /> : <Avatar name={name} className="size-20 text-xl" />}</div>}
          <p className="mt-3 text-[15px] font-semibold">{name}</p>
          <p className="text-xs text-muted-foreground">{role}</p>
        </div>
        {progress.length > 0 && (
          <div>
            <p className="mb-2.5 text-[13px] font-semibold">{progressTitle}</p>
            <ul className="space-y-3">{progress.map((p) => (
              <li key={p.label} className="flex items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-[11px] font-bold text-muted-foreground">{p.tag ?? (p.pct === null ? '—' : Math.round(p.pct))}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{p.label}</span>
                  {p.sub && <span className="block truncate text-[11px] text-muted-foreground">{p.sub}</span>}
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted"><span className={cn('block h-full rounded-full', (p.pct ?? 0) >= 75 ? 'bg-brand' : (p.pct ?? 0) >= 50 ? 'bg-lilac' : 'bg-coral')} style={{ width: `${Math.max(0, Math.min(100, p.pct ?? 0))}%` }} /></span>
                </span>
              </li>))}</ul>
          </div>
        )}
        <div>
          <p className="mb-2.5 flex items-center justify-between text-[13px] font-semibold">{t('shell.reminders', 'Reminders')}{!!notes.data?.items.length && <span className="size-2 rounded-full bg-coral" />}</p>
          {!notes.data ? <div className="h-24 animate-pulse rounded-xl bg-muted" /> : !notes.data.items.length ? <p className="text-xs text-muted-foreground">Nothing coming up.</p> : (
            <ul className="space-y-2.5">{notes.data.items.slice(0, 5).map((n) => (
              <li key={n.id}><Link to={n.to} className="flex items-start gap-3 rounded-xl p-1 hover:bg-muted/60">
                <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl [&_svg]:size-4', n.urgent ? 'bg-coral-soft text-coral' : 'bg-brand-soft text-brand')}>{ICON[n.category] ?? <Mail />}</span>
                <span className="min-w-0 flex-1"><span className="line-clamp-2 text-[13px] font-medium leading-snug">{n.title}</span><span className="text-[11px] text-muted-foreground">{f.date(n.at, { day: 'numeric', month: 'short', weekday: 'short' })}</span></span>
              </Link></li>))}</ul>
          )}
        </div>
      </div>
    </aside>
  )
}

/** Home page frame: main content, plus the right panel on wide screens. */
export function HomeLayout({ aside, children }: { aside?: ReactNode; children: ReactNode }) {
  return <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_19rem]"><div className="min-w-0">{children}</div>{aside}</div>
}
