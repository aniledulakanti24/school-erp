// Thin fetch wrapper. Point API_BASE at a real backend to replace the mock service worker.
import { enqueue, isOffline, recall, remember, sync, type QueuedWrite } from './offline'
export const API_BASE = import.meta.env.VITE_API_BASE ?? ''
const SESSION_KEY = 'unifiedtree-erp-session'

export function getSessionUserId(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY)
  } catch {
    return null
  }
}

export function setSessionUserId(id: string | null) {
  try {
    if (id) localStorage.setItem(SESSION_KEY, id)
    else localStorage.removeItem(SESSION_KEY)
  } catch {
    /* ignore */
  }
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function send(method: string, path: string, body: unknown, uid: string | null, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...extra }
  if (uid) headers['X-User-Id'] = uid
  const res = await fetch(`${API_BASE}/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  return { res, data }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const uid = getSessionUserId()
  if (isOffline()) {
    if (method === 'GET') {
      const hit = recall(uid, path)
      if (hit.hit) return hit.data as T
      throw new ApiError(503, 'You are offline and this page was not opened while online')
    }
    const queued = enqueue(uid, method, path, body)
    if (queued) return queued as T
    throw new ApiError(503, 'You are offline — this action needs a connection')
  }
  const { res, data } = await send(method, path, body, uid)
  if (!res.ok) throw new ApiError(res.status, (data as { message?: string }).message ?? res.statusText)
  if (method === 'GET') remember(uid, path, data)
  return data as T
}

/** Replays one queued write; the server uses X-Queued-At to detect edits made by others in the meantime. */
export const replay = async (w: QueuedWrite) => {
  const { res, data } = await send(w.method, w.path, w.body, w.uid, { 'X-Queued-At': w.queuedAt })
  return { ok: res.ok, status: res.status, message: (data as { message?: string }).message ?? res.statusText }
}
export const syncOutbox = () => sync(replay)

export const api = {
  get: <T,>(path: string) => request<T>('GET', path),
  post: <T,>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T,>(path: string, body?: unknown) => request<T>('PUT', path, body ?? {}),
  patch: <T,>(path: string, body?: unknown) => request<T>('PATCH', path, body ?? {}),
  del: <T,>(path: string) => request<T>('DELETE', path),
}

export const qs = (params: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  })
  const s = p.toString()
  return s ? `?${s}` : ''
}
