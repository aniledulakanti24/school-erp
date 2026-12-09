// Building blocks shared by the phone apps (family, student and teacher).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ChevronRight, LayoutDashboard, LogOut, MessageSquare, Send, WifiOff } from 'lucide-react'
import { api } from '@/lib/api'
import type { ThreadDetail, ThreadRow } from '@/lib/apiTypes'
import { errorMessage } from '@/lib/queries'
import { useFormat, useSession } from '@/lib/session'
import { cn, firstName } from '@/lib/utils'
import { Avatar, Skeleton, useToast } from '@/components/ui'
import { SchoolMark } from '@/components/SchoolMark'
import { useSimple } from '@/i18n/simple'

export type AppTab<T extends string> = { id: T; label: string; icon: ReactNode; badge?: number }

/** Phone frame: full-screen on a phone, a device outline on a desktop. Header, scrolling body, bottom tab bar. */
export function AppFrame<T extends string>({ tabs, tab, onTab, sub, children, overlay }: { tabs: AppTab<T>[]; tab: T; onTab: (t: T) => void; sub?: ReactNode; children: ReactNode; overlay?: ReactNode }) {
  const { me, signOut } = useSession()
  const online = useOnline()
  const { s: sx, lang } = useSimple()
  const hour = new Date().getHours()
  const body = useRef<HTMLElement>(null)
  useEffect(() => { body.current?.scrollTo({ top: 0 }) }, [tab])
  if (!me) return null
  return (
    <div className="flex min-h-dvh items-center justify-center bg-muted sm:py-6">
      <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-background sm:h-[52rem] sm:max-h-[calc(100dvh-3rem)] sm:w-[24rem] sm:rounded-[2.5rem] sm:border-[10px] sm:border-neutral-900 sm:shadow-2xl">
        <header className="border-b border-sidebar-border bg-sidebar px-4 pb-3 text-sidebar-strong" style={{ paddingTop: 'max(env(safe-area-inset-top), 1rem)' }}>
          <div className="flex items-center gap-3">
            <SchoolMark tenant={me.tenant} className="size-9 bg-white" />
            <div className="min-w-0 flex-1"><p className="truncate text-[11px] text-sidebar-muted">{me.tenant?.name}</p><p className="truncate text-[15px] font-semibold">{lang === 'en' ? `${hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}, ${firstName(me.user.name)}` : sx('hi', { name: firstName(me.user.name) })}</p></div>
            <Link to="/" aria-label="Open the full site" className="rounded-md p-2 text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-strong"><LayoutDashboard className="size-5" /></Link>
            <button aria-label="Sign out" onClick={signOut} className="rounded-md p-2 text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-strong"><LogOut className="size-5" /></button>
          </div>
          {sub && <div className="mt-3">{sub}</div>}
        </header>
        {!online && <p className="flex items-center gap-2 bg-warning/15 px-4 py-1.5 text-xs text-warning"><WifiOff className="size-3.5" />Offline — changes are saved and sent when you reconnect</p>}
        <main ref={body} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</main>
        <nav className="grid border-t border-border bg-card" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))`, paddingBottom: 'env(safe-area-inset-bottom)' }} aria-label="App sections">
          {tabs.map((n) => (
            <button key={n.id} onClick={() => onTab(n.id)} aria-current={tab === n.id ? 'page' : undefined} className={cn('relative flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium [&_svg]:size-5', tab === n.id ? 'text-brand' : 'text-muted-foreground')}>
              {tab === n.id && <span className="absolute inset-x-6 top-0 h-0.5 rounded-full bg-brand" />}
              <span className="relative">{n.icon}{!!n.badge && <span className="absolute -end-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[9px] text-white">{n.badge}</span>}</span>{n.label}
            </button>))}
        </nav>
        {overlay}
      </div>
    </div>
  )
}

function useOnline() {
  const [on, setOn] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  useEffect(() => { const a = () => setOn(true); const b = () => setOn(false); addEventListener('online', a); addEventListener('offline', b); return () => { removeEventListener('online', a); removeEventListener('offline', b) } }, [])
  return on
}

/** Full-height panel that slides over the app (message thread, details). */
export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="absolute inset-0 z-30 flex flex-col bg-background" role="dialog" aria-label={title}>
      <div className="flex items-center gap-2 border-b border-border bg-card px-2 py-2" style={{ paddingTop: 'max(env(safe-area-inset-top), 0.5rem)' }}>
        <button onClick={onClose} aria-label="Back" className="rounded-md p-2 hover:bg-muted"><ArrowLeft className="size-5" /></button>
        <p className="min-w-0 flex-1 truncate font-semibold">{title}</p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
      {footer && <div className="border-t border-border bg-card p-3" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 0.75rem)' }}>{footer}</div>}
    </div>
  )
}

export const AppSection = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <section><div className="mb-2 flex items-center justify-between"><h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>{action}</div>{children}</section>
)
export const AppCard = ({ className, children }: { className?: string; children: ReactNode }) => <div className={cn('rounded-xl border border-border bg-card shadow-card', className)}>{children}</div>
export const AppEmpty = ({ icon, text }: { icon: ReactNode; text: string }) => <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border-strong px-4 py-8 text-center text-sm text-muted-foreground [&_svg]:size-6">{icon}{text}</div>
export function AppStat({ label, value, hint, tone = 'brand', onClick }: { label: string; value: ReactNode; hint?: string; tone?: 'brand' | 'warning' | 'danger' | 'info' | 'success'; onClick?: () => void }) {
  const bar = { brand: 'bg-brand', warning: 'bg-warning', danger: 'bg-danger', info: 'bg-info', success: 'bg-success' }[tone]
  const C = onClick ? 'button' : 'div'
  return <C onClick={onClick} className="relative overflow-hidden rounded-xl border border-border bg-card p-3 text-start shadow-card"><span className={cn('absolute inset-y-0 start-0 w-1', bar)} /><p className="text-[11px] text-muted-foreground">{label}</p><p className="text-[22px] font-semibold tracking-tight tabular-nums">{value}</p>{hint && <p className="truncate text-[11px] text-muted-foreground">{hint}</p>}</C>
}
export const LinkRow = ({ to, icon, label, hint }: { to: string; icon: ReactNode; label: string; hint?: string }) => (
  <Link to={to} className="flex items-center gap-3 px-3 py-3 text-sm hover:bg-muted/60"><span className="flex size-8 items-center justify-center rounded-lg bg-brand-soft text-brand [&_svg]:size-4">{icon}</span><span className="min-w-0 flex-1"><span className="block font-medium">{label}</span>{hint && <span className="block truncate text-xs text-muted-foreground">{hint}</span>}</span><ChevronRight className="size-4 text-muted-foreground" /></Link>
)

export const useThreads = () => useQuery({ queryKey: ['messages'], queryFn: () => api.get<ThreadRow[]>('/messages') })

/** Inbox with conversations that open and can be answered inside the app. */
export function InboxTab({ open }: { open: (id: string) => void }) {
  const f = useFormat()
  const q = useThreads()
  if (!q.data) return <Skeleton className="h-64" />
  if (!q.data.length) return <AppEmpty icon={<MessageSquare />} text="No messages yet." />
  return (
    <AppCard className="divide-y divide-border overflow-hidden">{q.data.map((t) => (
      <button key={t.id} onClick={() => open(t.id)} className="flex w-full gap-3 px-3 py-3 text-start hover:bg-muted/60">
        <Avatar name={t.with[0]?.name ?? '?'} />
        <div className="min-w-0 flex-1"><div className="flex justify-between gap-2"><p className={cn('truncate text-sm', t.unread ? 'font-semibold' : 'font-medium')}>{t.with.map((w) => w.name).join(', ')}</p>{t.last && <span className="shrink-0 text-[11px] text-muted-foreground">{f.date(t.last.at, { day: 'numeric', month: 'short' })}</span>}</div>
          <p className="truncate text-[13px]">{t.subject}</p><p className="truncate text-xs text-muted-foreground">{t.last?.body}</p></div>
        {t.unread > 0 && <span className="mt-1 flex size-5 shrink-0 items-center justify-center rounded-full bg-brand text-[10px] text-brand-foreground">{t.unread}</span>}
      </button>))}
    </AppCard>
  )
}

export function ThreadSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const f = useFormat()
  const { me } = useSession()
  const qc = useQueryClient()
  const toast = useToast()
  const [body, setBody] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const q = useQuery({ queryKey: ['thread', id], queryFn: () => api.get<ThreadDetail>(`/messages/${id}`) })
  useEffect(() => { void qc.invalidateQueries({ queryKey: ['messages'] }) }, [q.data, qc])
  useEffect(() => { end.current?.scrollIntoView() }, [q.data?.messages.length])
  const send = useMutation({
    mutationFn: () => api.post(`/messages/${id}`, { body }),
    onSuccess: () => { setBody(''); void qc.invalidateQueries({ queryKey: ['thread', id] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const names = Object.fromEntries((q.data?.participants ?? []).map((p) => [p.id, p.name]))
  return (
    <Sheet title={q.data?.subject ?? 'Conversation'} onClose={onClose} footer={
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (body.trim()) send.mutate() }}>
        <input aria-label="Reply" value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a reply…" className="h-11 min-w-0 flex-1 rounded-full border border-border-strong bg-background px-4 text-sm focus:outline-2 focus:outline-brand" />
        <button disabled={!body.trim() || send.isPending} aria-label="Send" className="flex size-11 items-center justify-center rounded-full bg-brand text-brand-foreground disabled:opacity-50"><Send className="size-4" /></button>
      </form>}>
      {!q.data ? <Skeleton className="h-64" /> : <div className="space-y-2">
        <p className="text-center text-xs text-muted-foreground">With {q.data.participants.filter((p) => p.id !== me?.user.id).map((p) => `${p.name}${p.title ? ` (${p.title})` : ''}`).join(', ')}</p>
        {q.data.messages.map((m) => { const mine = m.authorId === me?.user.id; return (
          <div key={m.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[80%] rounded-2xl px-3 py-2 text-sm', mine ? 'rounded-ee-sm bg-brand text-brand-foreground' : 'rounded-es-sm border border-border bg-card')}>
              {!mine && <p className="mb-0.5 text-[11px] font-medium text-muted-foreground">{names[m.authorId] ?? ''}</p>}
              <p className="whitespace-pre-wrap">{m.body}</p>
              <p className={cn('mt-1 text-end text-[10px]', mine ? 'text-white/70' : 'text-muted-foreground')}>{f.date(m.at, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>
            </div>
          </div>) })}
        <div ref={end} />
      </div>}
    </Sheet>
  )
}
