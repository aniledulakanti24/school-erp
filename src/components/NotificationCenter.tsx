import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Bell, BellOff, BookOpen, CalendarCheck, CheckCheck, MessageSquare, Settings2, ShieldCheck, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import { Button } from './ui'

export type Category = 'attendance' | 'fees' | 'academic' | 'messages' | 'admin'
export type Note = { id: string; category: Category; title: string; body: string; at: string; to: string; urgent?: boolean }
const CATS: { id: Category; label: string; icon: React.ReactNode; tone: string }[] = [
  { id: 'attendance', label: 'Attendance', icon: <CalendarCheck />, tone: 'bg-danger/10 text-danger' },
  { id: 'fees', label: 'Fees', icon: <Wallet />, tone: 'bg-warning/10 text-warning' },
  { id: 'academic', label: 'Homework & results', icon: <BookOpen />, tone: 'bg-info/10 text-info' },
  { id: 'messages', label: 'Messages & notices', icon: <MessageSquare />, tone: 'bg-brand-soft text-brand' },
  { id: 'admin', label: 'Approvals & office', icon: <ShieldCheck />, tone: 'bg-muted text-foreground' },
]
type Prefs = { read: string[]; seen: string[]; browser: boolean; cats: Record<Category, boolean> }
const DEFAULT: Prefs = { read: [], seen: [], browser: false, cats: { attendance: true, fees: true, academic: true, messages: true, admin: true } }
const key = (uid: string) => `unifiedtree-erp-notify-${uid}`
const load = (uid: string): Prefs => { try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem(key(uid)) ?? '{}') } } catch { return DEFAULT } }
const save = (uid: string, p: Prefs) => { try { localStorage.setItem(key(uid), JSON.stringify({ ...p, read: p.read.slice(-300), seen: p.seen.slice(-300) })) } catch { /* private mode */ } }

function ago(iso: string) {
  const s = (Date.now() - Date.parse(iso)) / 1000
  if (s < 0) return new Date(iso).toDateString() === new Date().toDateString() ? 'today' : 'upcoming'
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}

/** Bell button + panel: a role-specific feed with read state, category filters and optional browser notifications. */
export function NotificationCenter({ open, onToggle, onClose }: { open: boolean; onToggle: () => void; onClose: () => void }) {
  const { user, tenant } = useMe()
  const navigate = useNavigate()
  const [prefs, setPrefsState] = useState<Prefs>(() => load(user.id))
  const setPrefs = (fn: (p: Prefs) => Prefs) => setPrefsState((p) => { const n = fn(p); save(user.id, n); return n })
  const [view, setView] = useState<'list' | 'settings'>('list')
  const [filter, setFilter] = useState<'all' | 'unread' | Category>('all')
  const feed = useQuery({ queryKey: ['notifications'], queryFn: () => api.get<{ items: Note[] }>('/notifications'), refetchInterval: 60_000, enabled: user.role !== 'SUPER_ADMIN' })
  const approvals = useQuery({ queryKey: ['approvals'], queryFn: () => api.get<{ items: { id: string; at: string }[] }>('/approvals'), enabled: user.role === 'INST_ADMIN', refetchInterval: 60_000 })
  const items = useMemo(() => {
    const list = [...(feed.data?.items ?? [])]
    const n = approvals.data?.items.length ?? 0
    if (n) list.unshift({ id: `approvals-${n}`, category: 'admin', title: `${n} item${n === 1 ? '' : 's'} waiting for your approval`, body: 'Leave, admissions, research and orders', at: new Date().toISOString(), to: '/approvals' })
    return list
  }, [feed.data, approvals.data])
  const isRead = (n: Note) => prefs.read.includes(n.id)
  const unread = items.filter((n) => !isRead(n) && prefs.cats[n.category]).length
  const shown = items.filter((n) => (filter === 'all' ? true : filter === 'unread' ? !isRead(n) : n.category === filter))

  // Browser notifications: new items (not seen before) in enabled categories, while the app is open or installed.
  const first = useRef(true)
  useEffect(() => {
    if (!feed.data) return
    const fresh = items.filter((n) => !prefs.seen.includes(n.id))
    if (!fresh.length) { first.current = false; return }
    if (!first.current && prefs.browser && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      fresh.filter((n) => prefs.cats[n.category]).slice(0, 3).forEach((n) => {
        const note = new Notification(n.title, { body: n.body, tag: n.id, icon: tenant?.logo })
        note.onclick = () => { window.focus(); navigate(n.to); note.close() }
      })
    }
    first.current = false
    setPrefs((p) => ({ ...p, seen: [...p.seen, ...fresh.map((n) => n.id)] }))
  }, [items]) // eslint-disable-line react-hooks/exhaustive-deps

  const openItem = (n: Note) => { setPrefs((p) => ({ ...p, read: [...new Set([...p.read, n.id])] })); onClose(); navigate(n.to) }
  const markAll = () => setPrefs((p) => ({ ...p, read: [...new Set([...p.read, ...items.map((n) => n.id)])] }))
  const perm = typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  const enableBrowser = async (on: boolean) => {
    if (on && perm !== 'granted') { if (perm === 'unsupported') return; const r = await Notification.requestPermission(); if (r !== 'granted') return }
    setPrefs((p) => ({ ...p, browser: on }))
    if (on) new Notification('Notifications are on', { body: 'You will be alerted about attendance, fees, homework and messages you choose.', icon: tenant?.logo })
  }
  const cat = (c: Category) => CATS.find((x) => x.id === c)!

  return (
    <div className="relative">
      <Button variant="ghost" size="icon" className="relative" onClick={() => { setView('list'); onToggle() }} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open}>
        <Bell />{unread > 0 && <span className="absolute -end-0.5 -top-0.5 min-w-4 rounded-full bg-danger px-1 text-[10px] font-semibold leading-4 text-white">{unread > 99 ? '99+' : unread}</span>}
      </Button>
      {open && (
        <div className="fixed inset-x-2 top-14 z-50 flex max-h-[min(36rem,calc(100dvh-5rem))] flex-col rounded-xl border border-border bg-card shadow-pop sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:mt-2 sm:w-[26rem]" role="dialog" aria-label="Notifications">
          {view === 'settings' ? (
            <>
              <div className="flex items-center gap-2 border-b border-border px-3 py-2.5"><Button size="icon" variant="ghost" aria-label="Back" onClick={() => setView('list')}><ArrowLeft /></Button><p className="font-semibold">Notification settings</p></div>
              <div className="space-y-4 overflow-y-auto p-4 text-sm">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Show me</p>
                  {CATS.map((c) => (
                    <label key={c.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-1 py-1.5 hover:bg-muted/60">
                      <span className={cn('flex size-7 items-center justify-center rounded-lg [&_svg]:size-3.5', c.tone)}>{c.icon}</span><span className="flex-1">{c.label}</span>
                      <input type="checkbox" checked={prefs.cats[c.id]} onChange={(e) => setPrefs((p) => ({ ...p, cats: { ...p.cats, [c.id]: e.target.checked } }))} className="size-4 accent-[var(--brand)]" />
                    </label>))}
                </div>
                <div className="rounded-lg border border-border p-3">
                  <label className="flex cursor-pointer items-center gap-3"><span className="flex-1"><span className="block font-medium">Browser notifications</span><span className="text-xs text-muted-foreground">Pop-up alerts on this device while the app is open or installed</span></span>
                    <input type="checkbox" disabled={perm === 'unsupported' || perm === 'denied'} checked={prefs.browser && perm === 'granted'} onChange={(e) => void enableBrowser(e.target.checked)} className="size-4 accent-[var(--brand)]" /></label>
                  {perm === 'denied' && <p className="mt-2 flex items-center gap-1.5 text-xs text-warning"><BellOff className="size-3.5" />Blocked in this browser. Allow notifications for this site in the browser’s site settings.</p>}
                  {perm === 'unsupported' && <p className="mt-2 text-xs text-muted-foreground">This browser does not support notifications.</p>}
                </div>
                <p className="text-xs text-muted-foreground">SMS and WhatsApp alerts for parents are set by the school. Alerts when the app is fully closed need the production push service.</p>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
                <p className="flex-1 font-semibold">Notifications{unread > 0 && <span className="ms-2 rounded-full bg-danger/10 px-1.5 text-xs text-danger">{unread} new</span>}</p>
                <Button size="sm" variant="ghost" disabled={!unread} onClick={markAll}><CheckCheck />Mark all read</Button>
                <Button size="icon" variant="ghost" aria-label="Notification settings" onClick={() => setView('settings')}><Settings2 /></Button>
              </div>
              <div className="flex gap-1 overflow-x-auto border-b border-border px-3 py-2 text-xs">
                {[{ id: 'all', label: 'All' }, { id: 'unread', label: 'Unread' }, ...CATS.filter((c) => items.some((n) => n.category === c.id)).map((c) => ({ id: c.id, label: c.label.split(' ')[0] }))].map((x) => (
                  <button key={x.id} onClick={() => setFilter(x.id as typeof filter)} className={cn('shrink-0 rounded-full border px-2.5 py-1 font-medium', filter === x.id ? 'border-brand bg-brand-soft text-brand' : 'border-border text-muted-foreground hover:bg-muted')}>{x.label}</button>))}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {!feed.data ? <p className="p-6 text-center text-sm text-muted-foreground">Loading…</p> : !shown.length ? (
                  <div className="flex flex-col items-center gap-2 p-8 text-center text-sm text-muted-foreground"><CheckCheck className="size-6" />{filter === 'unread' ? 'No unread notifications.' : 'You’re all caught up.'}</div>
                ) : <ul className="divide-y divide-border">{shown.map((n) => { const c = cat(n.category); const read = isRead(n); return (
                  <li key={n.id}><button onClick={() => openItem(n)} className={cn('flex w-full gap-3 px-4 py-3 text-start hover:bg-muted/60', !read && 'bg-brand-soft/30')}>
                    <span className={cn('mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4', c.tone)}>{c.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className={cn('block text-[13px]', read ? 'text-foreground/80' : 'font-semibold')}>{n.title}</span>
                      <span className="line-clamp-2 text-xs text-muted-foreground">{n.body}</span>
                      <span className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">{ago(n.at)}{n.urgent && <span className="rounded bg-danger/10 px-1 font-medium text-danger">urgent</span>}</span>
                    </span>
                    {!read && <span className="mt-2 size-2 shrink-0 rounded-full bg-brand" aria-label="unread" />}
                  </button></li>) })}</ul>}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
