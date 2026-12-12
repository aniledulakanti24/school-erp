// Demo database for the mock backend.
// Persisted in IndexedDB (no 5 MB cap, so photos fit); falls back to localStorage, then to memory.
import { createSeed, DB_VERSION, type Db } from './seed'
import { fitBuses } from './seed-ops'

const LEGACY_KEY = 'unifiedtree-erp-db'
const IDB_NAME = 'unifiedtree-erp'
const STORE = 'kv'
const KEY = 'db'
let cache: Db | null = null
let idbOk = typeof indexedDB !== 'undefined'

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function idbGet(): Promise<Db | undefined> {
  const db = await openIdb()
  return new Promise((resolve, reject) => {
    const r = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY)
    r.onsuccess = () => resolve(r.result as Db | undefined)
    r.onerror = () => reject(r.error)
  })
}

async function idbPut(value: Db) {
  const db = await openIdb()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(value, KEY)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

/** Load the database before the mock API starts. */
export async function initDb() {
  if (cache) return
  if (idbOk) {
    try {
      const stored = await idbGet()
      if (stored?.version === DB_VERSION) {
        cache = stored
        if (fitBuses(cache)) writeNow()
        return
      }
    } catch {
      idbOk = false
    }
  }
  try {
    const raw = localStorage.getItem(LEGACY_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Db
      if (parsed.version === DB_VERSION) { cache = parsed; fitBuses(cache) }
    }
  } catch {
    /* ignore */
  }
  if (!cache) cache = createSeed()
  fitBuses(cache) // repair bus routes stored over capacity by older demo data
  writeNow()
}

export function getDb(): Db {
  if (!cache) {
    cache = createSeed()
    fitBuses(cache)
    persist()
  }
  return cache
}

function writeNow() {
  if (!cache) return
  if (idbOk) {
    const snapshot = cache
    idbPut(snapshot)
      .then(() => {
        try {
          localStorage.removeItem(LEGACY_KEY) // migrated: free the small quota
        } catch {
          /* ignore */
        }
      })
      .catch(() => {
        idbOk = false
        writeLocal()
      })
  } else writeLocal()
}

function writeLocal() {
  try {
    localStorage.setItem(LEGACY_KEY, JSON.stringify(cache))
  } catch {
    /* quota exceeded or private mode: keep working in memory */
  }
}

let timer: ReturnType<typeof setTimeout> | null = null
/** Debounced save — many handlers mutate in quick succession. */
export function persist() {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    writeNow()
  }, 250)
}

export function resetDb() {
  cache = createSeed()
  writeNow()
  return cache
}
