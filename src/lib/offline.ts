// Offline-first support: a read cache for GET responses and an outbox for writes made while offline.
// When the connection returns, queued writes replay in order; the server rejects stale writes with 409 (conflict).
//
// "Offline" means the browser reports no network, or a teacher switched on "Work offline" to rehearse it —
// the mock backend runs in this browser, so real connectivity alone would never cut it off.

export interface QueuedWrite { id: string; uid: string; method: string; path: string; body: unknown; queuedAt: string; label: string }
export interface SyncProblem extends QueuedWrite { status: number; message: string }

const KEYS = { cache: 'unifiedtree-erp-offline-cache', outbox: 'unifiedtree-erp-outbox', problems: 'unifiedtree-erp-sync-problems', forced: 'unifiedtree-erp-work-offline' }
const load = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d } catch { return d } }
const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* quota or private mode: keep in memory */ } }

let cache: Record<string, unknown> = load(KEYS.cache, {})
let outbox: QueuedWrite[] = load(KEYS.outbox, [])
let problems: SyncProblem[] = load(KEYS.problems, [])
let forced = load(KEYS.forced, false)
let syncing = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
export const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/** Writes that can be safely queued, with the response the page expects and an optimistic update of the read cache. */
const QUEUEABLE: { match: RegExp; method: string; label: (b: Record<string, unknown>) => string; reply: Record<string, unknown>; toggle?: boolean; patch?: (b: Record<string, unknown>, path: string) => [string, (old: Record<string, unknown>) => Record<string, unknown>] }[] = [
  {
    match: /^\/attendance\/sheet$/, method: 'PUT', label: (b) => `Attendance · ${b.date}`, reply: { ok: true, queued: true, notifiedGuardians: 0 },
    patch: (b) => [`/attendance/sheet?sectionId=${b.sectionId}&date=${b.date}`, (old) => ({ ...old, sheet: { id: `${b.sectionId}|${b.date}`, sectionId: b.sectionId, date: b.date, marks: b.marks, markedBy: 'you (offline)', markedAt: new Date().toISOString() } })],
  },
  {
    match: /^\/exams\/[^/]+\/sheet$/, method: 'PUT', label: () => 'Marks entry', reply: { ok: true, queued: true },
    patch: (b, path) => [`${path}?sectionId=${b.sectionId}&courseId=${b.courseId}`, (old) => ({ ...old, sheet: { ...((old.sheet as object) ?? {}), marks: b.marks, updatedAt: new Date().toISOString() } })],
  },
  { match: /^\/lms\/lessons\/[^/]+\/complete$/, method: 'POST', label: () => 'Lesson progress', reply: { done: true, queued: true }, toggle: true },
]

export const isOffline = () => forced || (typeof navigator !== 'undefined' && navigator.onLine === false)
export const workOffline = () => forced
export const pending = () => outbox
export const syncProblems = () => problems
export const isSyncing = () => syncing

export function setWorkOffline(v: boolean, send: Sender) {
  forced = v
  save(KEYS.forced, v)
  emit()
  if (!v) void sync(send)
}

const cacheKey = (uid: string | null, path: string) => `${uid ?? '-'}|${path}`
export function remember(uid: string | null, path: string, data: unknown) {
  cache[cacheKey(uid, path)] = data
  const keys = Object.keys(cache)
  if (keys.length > 400) keys.slice(0, keys.length - 400).forEach((k) => delete cache[k])
  save(KEYS.cache, cache)
}
export function recall(uid: string | null, path: string): { hit: boolean; data?: unknown } {
  const k = cacheKey(uid, path)
  return k in cache ? { hit: true, data: cache[k] } : { hit: false }
}

/** Queue a write if this endpoint supports offline use; returns the stand-in response, or null if it cannot be queued. */
export function enqueue(uid: string | null, method: string, path: string, body: unknown): unknown | null {
  const rule = QUEUEABLE.find((r) => r.method === method && r.match.test(path))
  if (!rule || !uid) return null
  const b = (body ?? {}) as Record<string, unknown>
  // a later edit of the same record replaces the earlier queued one
  const same = (w: QueuedWrite) => w.uid === uid && w.method === method && w.path === path && JSON.stringify({ ...(w.body as object), marks: undefined }) === JSON.stringify({ ...b, marks: undefined })
  if (rule.toggle && outbox.some(same)) {
    // toggled back before syncing: the two changes cancel out
    outbox = outbox.filter((w) => !same(w))
    save(KEYS.outbox, outbox)
    emit()
    return { ...rule.reply, done: false }
  }
  outbox = [...outbox.filter((w) => !same(w)), { id: `q-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, uid, method, path, body, queuedAt: new Date().toISOString(), label: rule.label(b) }]
  save(KEYS.outbox, outbox)
  if (rule.patch) {
    const [k, fn] = rule.patch(b, path)
    const hit = recall(uid, k)
    if (hit.hit) remember(uid, k, fn(hit.data as Record<string, unknown>))
  }
  emit()
  return rule.reply
}

export type Sender = (w: QueuedWrite) => Promise<{ ok: boolean; status: number; message: string }>

/** Replay queued writes in order. Network failures stop the run; server rejections become sync problems. */
export async function sync(send: Sender) {
  if (syncing || isOffline() || !outbox.length) return
  syncing = true
  emit()
  try {
    while (outbox.length && !isOffline()) {
      const w = outbox[0]
      let r: Awaited<ReturnType<Sender>>
      try { r = await send(w) } catch { break }
      outbox = outbox.slice(1)
      if (!r.ok) problems = [...problems, { ...w, status: r.status, message: r.message }]
      save(KEYS.outbox, outbox)
      save(KEYS.problems, problems)
      emit()
    }
  } finally {
    syncing = false
    emit()
  }
}

export function dismissProblem(id: string) {
  problems = problems.filter((p) => p.id !== id)
  save(KEYS.problems, problems)
  emit()
}
export function clearOfflineData() {
  cache = {}; outbox = []; problems = []
  save(KEYS.cache, cache); save(KEYS.outbox, outbox); save(KEYS.problems, problems)
  emit()
}

/** Drop a user's cached pages (on sign-out, so a shared school computer does not keep their data). */
export function forgetUser(uid: string | null) {
  if (!uid) return
  Object.keys(cache).filter((k) => k.startsWith(`${uid}|`)).forEach((k) => delete cache[k])
  save(KEYS.cache, cache)
  emit()
}
