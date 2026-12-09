import { useEffect, useRef, useState } from 'react'
import { Accessibility, Pause, Volume2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from './ui'

type Prefs = { text: 'md' | 'lg' | 'xl'; dyslexic: boolean; contrast: boolean; calm: boolean }
const KEY = 'unifiedtree-erp-a11y'
const load = (): Prefs => { try { return { text: 'md', dyslexic: false, contrast: false, calm: false, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return { text: 'md', dyslexic: false, contrast: false, calm: false } } }

export function applyA11y(p: Prefs = load()) {
  const c = document.documentElement.classList
  c.toggle('a11y-text-lg', p.text === 'lg'); c.toggle('a11y-text-xl', p.text === 'xl')
  c.toggle('a11y-dyslexic', p.dyslexic); c.toggle('a11y-contrast', p.contrast); c.toggle('a11y-calm', p.calm)
}

/** Top-bar accessibility menu: text size, easy-read font, high contrast, reduced motion, and read-aloud. */
export function A11yMenu() {
  const [open, setOpen] = useState(false)
  const [p, setP] = useState<Prefs>(load)
  const [speaking, setSpeaking] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { applyA11y(p); try { localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* private mode */ } }, [p])
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', h); document.addEventListener('keydown', k)
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k) }
  }, [open])
  useEffect(() => () => { window.speechSynthesis?.cancel() }, [])
  const readAloud = () => {
    const synth = window.speechSynthesis
    if (!synth) return
    if (speaking) { synth.cancel(); setSpeaking(false); return }
    // read the selection if there is one, otherwise the page's main content
    const text = window.getSelection()?.toString().trim() || document.getElementById('main')?.innerText || ''
    const u = new SpeechSynthesisUtterance(text.slice(0, 4000))
    u.lang = document.documentElement.lang || 'en'
    u.onend = () => setSpeaking(false)
    synth.cancel(); synth.speak(u); setSpeaking(true)
  }
  const toggle = (k: 'dyslexic' | 'contrast' | 'calm', label: string, hint: string) => (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-muted">
      <span><span className="block text-sm font-medium">{label}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
      <input type="checkbox" className="size-4" checked={p[k]} onChange={(e) => setP({ ...p, [k]: e.target.checked })} />
    </label>
  )
  return (
    <div ref={ref} className="relative">
      <Button variant="ghost" size="icon" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Accessibility settings"><Accessibility /></Button>
      {open && (
        <div className="absolute end-0 top-full z-50 mt-2 w-72 rounded-xl border border-border bg-card p-2 shadow-pop" role="group" aria-label="Accessibility">
          <p className="px-2 py-1 text-sm font-semibold">Accessibility</p>
          <div className="px-2 py-2">
            <p className="mb-1 text-sm font-medium">Text size</p>
            <div className="flex rounded-lg bg-muted p-1" role="radiogroup" aria-label="Text size">
              {(['md', 'lg', 'xl'] as const).map((t, i) => <button key={t} role="radio" aria-checked={p.text === t} onClick={() => setP({ ...p, text: t })} className={cn('flex-1 cursor-pointer rounded-md py-1', p.text === t && 'bg-card font-medium shadow-sm')} style={{ fontSize: `${13 + i * 3}px` }}>A</button>)}
            </div>
          </div>
          {toggle('dyslexic', 'Easy-read font', 'Wider spacing, clearer letter shapes')}
          {toggle('contrast', 'High contrast', 'Stronger text, borders and focus rings')}
          {toggle('calm', 'Reduce motion', 'Turn off animations')}
          <button onClick={readAloud} disabled={!('speechSynthesis' in window)} className="mt-1 flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-start text-sm hover:bg-muted disabled:opacity-50">
            {speaking ? <Pause className="size-4" /> : <Volume2 className="size-4" />}<span><span className="block font-medium">{speaking ? 'Stop reading' : 'Read aloud'}</span><span className="block text-xs text-muted-foreground">Selected text, or this page</span></span>
          </button>
        </div>
      )}
    </div>
  )
}
