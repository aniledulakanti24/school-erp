import { useCallback, useSyncExternalStore } from 'react'

/** Per-user pinned pages and recently visited pages, kept in this browser only. */
const EVT = 'unifiedtree-erp-pins'
const key = (kind: 'pins' | 'recent', uid: string) => kind === 'pins' ? `unifiedtree-erp-favourites-${uid}` : `unifiedtree-erp-recent:${uid}`
const read = (k: string) => { try { return localStorage.getItem(k) ?? '[]' } catch { return '[]' } }
const parse = (s: string): string[] => { try { const v = JSON.parse(s); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [] } catch { return [] } }
const write = (k: string, list: string[]) => { try { localStorage.setItem(k, JSON.stringify(list)) } catch { /* private mode */ } window.dispatchEvent(new Event(EVT)) }
const subscribe = (cb: () => void) => { window.addEventListener(EVT, cb); window.addEventListener('storage', cb); return () => { window.removeEventListener(EVT, cb); window.removeEventListener('storage', cb) } }

export const MAX_PINS = 12
const MAX_RECENT = 6

export function usePins(uid: string) {
  const pinsRaw = useSyncExternalStore(subscribe, () => read(key('pins', uid)))
  const recentRaw = useSyncExternalStore(subscribe, () => read(key('recent', uid)))
  const pins = parse(pinsRaw)
  const recent = parse(recentRaw)
  const toggle = useCallback((to: string) => {
    const cur = parse(read(key('pins', uid)))
    write(key('pins', uid), cur.includes(to) ? cur.filter((x) => x !== to) : [...cur, to].slice(-MAX_PINS))
  }, [uid])
  return { pins, recent, toggle, isPinned: (to: string) => pins.includes(to) }
}

/** Remember a visited page at the front of the recent list. */
export function rememberVisit(uid: string, to: string) {
  const cur = parse(read(key('recent', uid)))
  if (cur[0] === to) return
  write(key('recent', uid), [to, ...cur.filter((x) => x !== to)].slice(0, MAX_RECENT))
}
