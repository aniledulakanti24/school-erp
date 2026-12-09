import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Lock } from 'lucide-react'
import { api } from '@/lib/api'
import { FRAMEWORKS } from '@/lib/frameworks'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { allLanguages } from '@/i18n/languages'
import type { Tenant } from '@/types'
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, PageHeader, Select, useToast } from '@/components/ui'
import { ADVANCED } from '@/lib/navigation'
import { SchoolMark } from '@/components/SchoolMark'


export default function SettingsPage() {
  const { t } = useTranslation()
  const { tenant } = useMe()
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [form, setForm] = useState<Pick<Tenant, 'name' | 'shortName' | 'brandColor' | 'defaultLanguage' | 'weekDays' | 'city' | 'logo' | 'motto' | 'sidebarStyle' | 'simpleMode' | 'insightReview'>>({
    name: tenant!.name, shortName: tenant!.shortName, brandColor: tenant!.brandColor, defaultLanguage: tenant!.defaultLanguage, weekDays: tenant!.weekDays, city: tenant!.city,
    logo: tenant!.logo ?? '', motto: tenant!.motto ?? '', sidebarStyle: tenant!.sidebarStyle ?? 'brand', simpleMode: tenant!.simpleMode ?? false, insightReview: tenant!.insightReview ?? false,
  })
  const onLogo = async (file?: File) => {
    if (!file) return
    try { setForm((x) => ({ ...x, logo: '' })); const url = await squareLogo(file); setForm((x) => ({ ...x, logo: url })) } catch (e) { toast(errorMessage(e), 'error') }
  }
  const pack = FRAMEWORKS[tenant!.framework]
  const save = useMutation({
    mutationFn: () => api.patch(`/tenants/${tenant!.id}`, form),
    onSuccess: () => {
      toast('Settings saved')
      void qc.invalidateQueries()
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  return (
    <>
      <PageHeader title={t('nav.settings')} description="Institution profile, branding and locale." actions={<Button loading={save.isPending} onClick={() => save.mutate()}>{t('common.save')}</Button>} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><div><CardTitle>Institution</CardTitle><CardDescription>{tenant!.subdomain}.unifiedtree.app</CardDescription></div></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" className="sm:col-span-2">{(id) => <Input id={id} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}</Field>
            <Field label="Short name">{(id) => <Input id={id} maxLength={5} value={form.shortName} onChange={(e) => setForm({ ...form, shortName: e.target.value.toUpperCase() })} />}</Field>
            <Field label="City">{(id) => <Input id={id} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />}</Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><div><CardTitle>Branding</CardTitle><CardDescription>Logo and motto, shown across the app and on report cards.</CardDescription></div></CardHeader>
          <CardContent>
            <p className="rounded-lg bg-brand-soft px-3 py-2 text-[13px] text-brand">UnifiedTree uses one soft lavender theme for every school, so screens look the same for every family. Your logo and motto appear on the sidebar, phone app, login page and report cards.</p>
            <div className="mt-5 grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
              <div>
                <p className="mb-1.5 text-xs font-medium text-foreground/80">School logo</p>
                <label className="flex size-24 cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-border-strong bg-muted/40 hover:border-brand">
                  {form.logo ? <img src={form.logo} alt="Logo preview" className="size-full object-contain p-1" /> : <span className="px-2 text-center text-[11px] text-muted-foreground">Upload PNG, JPG or SVG</span>}
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => void onLogo(e.target.files?.[0])} />
                </label>
                {form.logo && <button onClick={() => setForm({ ...form, logo: '' })} className="mt-1 text-xs text-danger hover:underline">Remove</button>}
              </div>
              <div className="space-y-3">
                <Field label="Motto (shown on report cards and the login page)">{(id) => <Input id={id} maxLength={80} value={form.motto ?? ''} placeholder="e.g. Knowledge is power" onChange={(e) => setForm({ ...form, motto: e.target.value })} />}</Field>
              </div>
            </div>
            <div className="mt-4 flex items-center gap-3 rounded-lg border border-border p-3">
              <SchoolMark tenant={{ ...form, logo: form.logo || undefined }} className="size-10" />
              <span className="min-w-0"><span className="block font-medium">{form.name}</span>{form.motto && <span className="block truncate text-xs italic text-muted-foreground">“{form.motto}”</span>}</span>
              <span className="ms-auto rounded-lg px-3 py-1.5 text-sm text-white" style={{ background: form.brandColor }}>Preview</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><div><CardTitle>Simple mode</CardTitle><CardDescription>Recommended for schools with fewer than about 500 students.</CardDescription></div></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3">
              <input type="checkbox" checked={!!form.simpleMode} onChange={(e) => setForm({ ...form, simpleMode: e.target.checked })} className="mt-0.5 size-4 accent-[var(--brand)]" />
              <span><span className="block font-medium">Hide advanced modules from the menu</span><span className="text-xs text-muted-foreground">Keeps the everyday essentials: learners, attendance, timetable, exams, fees, communication, transport and library. Hidden pages still work from search or a direct link, and nothing is deleted.</span></span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3">
              <input type="checkbox" checked={!!form.insightReview} onChange={(e) => setForm({ ...form, insightReview: e.target.checked })} className="mt-0.5 size-4 accent-[var(--brand)]" />
              <span><span className="block font-medium">Teachers review growth insights before families see them</span><span className="text-xs text-muted-foreground">Focus areas, tips and early warnings wait for the class teacher, who can hide a topic, reword a tip or add a note. Marks and topic results stay visible.</span></span>
            </label>
            <p className="text-xs text-muted-foreground">Hides {ADVANCED.length} pages, such as hostel, research, placements, OSM, accreditation, store and RFID gates.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Locale</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Field label="Default language for new users">{(id) => (
              <Select id={id} value={form.defaultLanguage} onChange={(e) => setForm({ ...form, defaultLanguage: e.target.value })}>
                {allLanguages().map((l) => <option key={l.code} value={l.code}>{l.english} — {l.native}{l.translated ? ' ✓' : ''}</option>)}
              </Select>
            )}</Field>
            <div>
              <p className="mb-2 text-sm font-medium">Working days</p>
              <div className="flex flex-wrap gap-1">
                {[1, 2, 3, 4, 5, 6, 7].map((d) => {
                  const on = form.weekDays.includes(d)
                  return (
                    <Button key={d} size="sm" variant={on ? 'default' : 'outline'} onClick={() => setForm({ ...form, weekDays: on ? form.weekDays.filter((x) => x !== d) : [...form.weekDays, d].sort() })}>
                      {f.weekday(d)}
                    </Button>
                  )
                })}
              </div>
            </div>
            <p className="text-sm text-muted-foreground">Currency {tenant!.currency} · Time zone {tenant!.timezone} · Sample {f.money(125000)}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div><CardTitle>Framework pack</CardTitle><CardDescription>Managed by the platform operator.</CardDescription></div>
            <Lock className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="font-medium">{pack.name}</p>
            <p className="text-muted-foreground">{pack.gradingScheme}</p>
            <div className="flex flex-wrap gap-1.5">{tenant!.levels.map((l) => <Badge key={l}>{t(`levels.${l}`)}</Badge>)}</div>
            <p><span className="text-muted-foreground">Regulatory reports: </span>{pack.reports.join(', ')}</p>
          </CardContent>
        </Card>
      </div>
    </>
  )
}

/** Shrinks an uploaded logo to a 160×160 PNG (transparent padding keeps the shape), so it stays small enough to store. */
async function squareLogo(file: File): Promise<string> {
  if (file.size > 5_000_000) throw new Error('Choose an image under 5 MB')
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('That file is not an image we can read')); i.src = url })
    const size = 160
    const c = document.createElement('canvas'); c.width = size; c.height = size
    const k = Math.min(size / (img.naturalWidth || size), size / (img.naturalHeight || size))
    const w = (img.naturalWidth || size) * k; const h = (img.naturalHeight || size) * k
    c.getContext('2d')!.drawImage(img, (size - w) / 2, (size - h) / 2, w, h)
    return c.toDataURL('image/png')
  } finally { URL.revokeObjectURL(url) }
}
