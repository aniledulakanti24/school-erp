import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Languages } from 'lucide-react'

// Chrome's built-in on-device Translator API (no text leaves the device). Feature-detected; absent elsewhere.
type TranslatorApi = { availability: (o: { sourceLanguage: string; targetLanguage: string }) => Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>; create: (o: { sourceLanguage: string; targetLanguage: string }) => Promise<{ translate: (t: string) => Promise<string> }> }
const api = () => (globalThis as { Translator?: TranslatorApi }).Translator

/** "Translate" link for announcements, into the reader's interface language, done on the device. */
export function TranslateText({ text, from = 'en' }: { text: string; from?: string }) {
  const { i18n } = useTranslation()
  const to = (i18n.resolvedLanguage ?? 'en').split('-')[0]
  const [out, setOut] = useState<string | null>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'unsupported'>('idle')
  if (to === from) return null
  const go = async (e: React.MouseEvent) => {
    e.stopPropagation()
    const T = api()
    if (!T) { setState('unsupported'); return }
    setState('busy')
    try {
      const a = await T.availability({ sourceLanguage: from, targetLanguage: to })
      if (a === 'unavailable') { setState('unsupported'); return }
      const t = await T.create({ sourceLanguage: from, targetLanguage: to })
      setOut(await t.translate(text))
      setState('idle')
    } catch { setState('unsupported') }
  }
  return (
    <span className="block" onClick={(e) => e.stopPropagation()}>
      {out ? <span className="mt-2 block rounded-lg bg-muted p-2 text-sm" lang={to}>{out}<span className="mt-1 block text-[10px] text-muted-foreground">Translated on this device</span></span>
        : <button type="button" onClick={go} className="mt-1 inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-brand" disabled={state === 'busy'}><Languages className="size-3" />{state === 'busy' ? 'Translating…' : state === 'unsupported' ? 'This browser cannot translate on-device (try Chrome 138+)' : `Translate to ${new Intl.DisplayNames([to], { type: 'language' }).of(to)}`}</button>}
    </span>
  )
}
