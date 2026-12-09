import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui'

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

// Captured at module load so an early `beforeinstallprompt` is not missed.
let deferred: PromptEvent | null = null
const listeners = new Set<() => void>()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as PromptEvent; listeners.forEach((l) => l()) })
  window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach((l) => l()) })
}

/** "Install app" button — shown only when the browser offers PWA installation. */
export function InstallButton() {
  const [, force] = useState(0)
  useEffect(() => { const l = () => force((n) => n + 1); listeners.add(l); return () => { listeners.delete(l) } }, [])
  if (!deferred) return null
  return (
    <Button variant="ghost" size="icon" className="hidden sm:inline-flex" aria-label="Install app" title="Install app" onClick={async () => { const e = deferred!; await e.prompt(); await e.userChoice; deferred = null; force((n) => n + 1) }}>
      <Download />
    </Button>
  )
}
