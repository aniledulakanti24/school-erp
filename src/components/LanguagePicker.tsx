import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Globe, Search } from 'lucide-react'
import { allLanguages, languageName, TRANSLATED } from '@/i18n/languages'
import { setLanguage } from '@/i18n'
import { Badge, Button, Dialog, Input } from './ui'
import { cn } from '@/lib/utils'
import { MACHINE_KEY, machineAvailable } from './PageTranslator'

export function LanguagePicker({ compact, startOpen, onDone }: { compact?: boolean; startOpen?: boolean; onDone?: () => void }) {
  const { t, i18n } = useTranslation()
  const [open, setOpenRaw] = useState(!!startOpen)
  const setOpen = (v: boolean) => { setOpenRaw(v); if (!v) onDone?.() }
  const [q, setQ] = useState('')
  const langs = useMemo(() => allLanguages(), [])
  const filtered = langs.filter((l) => !q || `${l.native} ${l.english} ${l.code}`.toLowerCase().includes(q.toLowerCase()))
  const current = langs.find((l) => l.code === i18n.language)

  return (
    <>
      {!startOpen && <Button variant="ghost" size={compact ? 'icon' : 'sm'} onClick={() => setOpen(true)} aria-label={t('common.language')}>
        <Globe />
        {!compact && <span className="max-w-28 truncate">{current?.native ?? i18n.language}</span>}
      </Button>}
      <Dialog open={open} onClose={() => setOpen(false)} title={t('common.language')} description={`${langs.length} languages · bundled UI translations marked “Full”; others use English until a translation pack is installed.`} wide>
        {!i18n.language.startsWith('en') && (
          <label className="mb-3 flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--brand)]" disabled={!machineAvailable()} defaultChecked={(() => { try { return localStorage.getItem(MACHINE_KEY) === '1' } catch { return false } })()}
              onChange={(e) => { try { localStorage.setItem(MACHINE_KEY, e.target.checked ? '1' : '0') } catch { /* private mode */ } window.location.reload() }} />
            <span><span className="block font-medium">Translate everything on this device</span><span className="text-xs text-muted-foreground">{machineAvailable() ? 'Pages without a full translation are translated by your browser, on this device — nothing is sent anywhere. Names and numbers may occasionally be translated too.' : 'Needs a browser with built-in translation (Chrome 138 or later). Common buttons and headings are translated either way.'}</span></span>
          </label>
        )}
        <div className="relative mb-4">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input autoFocus className="ps-9" placeholder={`${t('common.search')}…`} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="grid max-h-[55vh] grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((l) => (
            <button
              key={l.code}
              onClick={() => {
                setLanguage(l.code)
                setOpen(false)
              }}
              className={cn(
                'flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-start text-sm hover:bg-muted',
                i18n.language === l.code && 'bg-brand-soft',
              )}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium" dir={l.rtl ? 'rtl' : 'ltr'}>{l.native}</span>
                <span className="block truncate text-xs text-muted-foreground">{l.english} · {l.code}{l.rtl ? ' · RTL' : ''}</span>
              </span>
              {i18n.language === l.code ? <Check className="size-4 text-brand" /> : l.translated ? <Badge variant="success">Full</Badge> : null}
            </button>
          ))}
        </div>
      </Dialog>
    </>
  )
}

const ASKED = 'unifiedtree-erp-lang-asked'
/** Phone top-bar language button: big, simple choices in each language's own script. Asks once on first use. */
export function PhoneLanguageButton() {
  const { i18n } = useTranslation()
  const [sheet, setSheet] = useState(() => { try { return !localStorage.getItem('unifiedtree-erp-lang') && !localStorage.getItem(ASKED) } catch { return false } })
  const [all, setAll] = useState(false)
  const close = () => { setSheet(false); try { localStorage.setItem(ASKED, '1') } catch { /* private mode */ } }
  const cur = i18n.language.split('-')[0]
  return (
    <>
      <button onClick={() => setSheet(true)} aria-label="Language" className="grid size-9 cursor-pointer place-items-center rounded-full border border-border text-muted-foreground hover:bg-muted sm:hidden">
        <Globe className="size-[18px]" />
      </button>
      <Dialog open={sheet} onClose={close} title="Choose your language" description="You can change this any time from the globe button.">
        <div className="grid grid-cols-2 gap-2">
          {TRANSLATED.map((code) => (
            <button key={code} onClick={() => { setLanguage(code); close() }} className={cn('flex cursor-pointer flex-col items-start rounded-2xl border p-3 text-start transition', cur === code ? 'border-brand bg-brand-soft ring-1 ring-brand' : 'border-border hover:bg-muted')}>
              <span className="text-[17px] font-semibold" dir={code === 'ar' ? 'rtl' : 'ltr'}>{languageName(code)}</span>
              <span className="text-xs text-muted-foreground">{languageName(code, 'en')}</span>
            </button>
          ))}
        </div>
        <Button variant="ghost" className="mt-3 w-full" onClick={() => { close(); setAll(true) }}><Search />More languages</Button>
      </Dialog>
      {all && <LanguagePicker startOpen onDone={() => setAll(false)} />}
    </>
  )
}
