import { useEffect, useState } from 'react'
import { Square, Volume2 } from 'lucide-react'
import { speak, useSimple } from '@/i18n/simple'
import { cn } from '@/lib/utils'

/** A big “Listen” button that reads the screen’s sentences aloud in the chosen language, using voices on this device. */
export function ReadAloud({ lines, className }: { lines: string[]; className?: string }) {
  const { s, speechLang } = useSimple()
  const [on, setOn] = useState(false)
  const supported = typeof globalThis.speechSynthesis !== 'undefined'
  useEffect(() => () => { globalThis.speechSynthesis?.cancel() }, [])
  if (!supported) return null
  const toggle = () => {
    if (on) { globalThis.speechSynthesis.cancel(); setOn(false); return }
    if (speak(lines.join('. '), speechLang, () => setOn(false))) setOn(true)
  }
  return (
    <button type="button" onClick={toggle} aria-pressed={on} className={cn('flex h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold', on ? 'border-brand bg-brand text-brand-foreground' : 'border-border-strong bg-card', className)}>
      {on ? <Square className="size-4" /> : <Volume2 className="size-5" />}{on ? s('stop') : s('listen')}
    </button>
  )
}
