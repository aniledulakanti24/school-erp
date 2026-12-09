import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Cloud, CloudOff, RefreshCw, X } from 'lucide-react'
import { replay, syncOutbox } from '@/lib/api'
import { dismissProblem, isOffline, isSyncing, pending, setWorkOffline, subscribe, syncProblems, workOffline } from '@/lib/offline'
import { cn } from '@/lib/utils'
import { Button } from './ui'

const snapshot = () => `${isOffline()}|${workOffline()}|${isSyncing()}|${pending().length}|${syncProblems().length}`

/** Top-bar connection indicator: offline mode, queued changes, sync and conflicts. */
export function OfflineStatus() {
  const qc = useQueryClient()
  useSyncExternalStore(subscribe, snapshot)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const offline = isOffline()
  const queued = pending()
  const problems = syncProblems()
  const wasSyncing = useRef(false)

  useEffect(() => {
    const back = () => void syncOutbox()
    window.addEventListener('online', back)
    const t = setInterval(back, 30_000)
    void syncOutbox()
    return () => { window.removeEventListener('online', back); clearInterval(t) }
  }, [])
  useEffect(() => subscribe(() => {
    // after a sync finishes, refetch so pages show what the server now holds
    if (wasSyncing.current && !isSyncing()) void qc.invalidateQueries()
    wasSyncing.current = isSyncing()
  }), [qc])
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])

  const label = offline ? `Offline${queued.length ? ` · ${queued.length} waiting` : ''}` : isSyncing() ? 'Syncing…' : problems.length ? `${problems.length} not synced` : queued.length ? `${queued.length} waiting` : 'Online'
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`Connection: ${label}`}
        className={cn('flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-medium transition hover:bg-muted', offline ? 'text-warning' : problems.length ? 'text-danger' : 'text-muted-foreground')}>
        {offline ? <CloudOff className="size-4" /> : isSyncing() ? <RefreshCw className="size-4 animate-spin" /> : problems.length ? <AlertTriangle className="size-4" /> : <Cloud className="size-4" />}
        <span className={cn('hidden lg:inline', !offline && !queued.length && !problems.length && 'sr-only')}>{label}</span>
      </button>
      {open && (
        <div className="absolute end-0 top-full z-50 mt-2 w-80 rounded-xl border border-border bg-card p-3 text-sm shadow-pop">
          <div className="flex items-start justify-between gap-2">
            <div><p className="font-semibold">{offline ? 'You are offline' : 'You are online'}</p><p className="text-xs text-muted-foreground">Pages you have opened stay readable. Attendance, marks and lesson progress are saved here and sent when you reconnect.</p></div>
          </div>
          <label className="mt-3 flex cursor-pointer items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2">
            <span>Work offline<span className="block text-xs text-muted-foreground">Rehearse a classroom with no signal</span></span>
            <input type="checkbox" className="size-4" checked={workOffline()} onChange={(e) => setWorkOffline(e.target.checked, replay)} />
          </label>
          {queued.length > 0 && (
            <>
              <p className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Waiting to sync</p>
              <ul className="max-h-40 space-y-1 overflow-y-auto">{queued.map((w) => <li key={w.id} className="flex justify-between gap-2 text-xs"><span>{w.label}</span><span className="text-muted-foreground">{new Date(w.queuedAt).toLocaleTimeString()}</span></li>)}</ul>
              {!offline && <Button size="sm" variant="outline" className="mt-2 w-full" onClick={() => void syncOutbox()}><RefreshCw />Sync now</Button>}
            </>
          )}
          {problems.length > 0 && (
            <>
              <p className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wider text-danger">Not synced</p>
              <ul className="space-y-1.5">{problems.map((p) => (
                <li key={p.id} className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/5 p-2 text-xs">
                  <span className="flex-1"><span className="block font-medium">{p.label}</span>{p.message}</span>
                  <button className="cursor-pointer text-muted-foreground hover:text-foreground" onClick={() => dismissProblem(p.id)} aria-label="Dismiss"><X className="size-3.5" /></button>
                </li>
              ))}</ul>
            </>
          )}
        </div>
      )}
    </div>
  )
}
