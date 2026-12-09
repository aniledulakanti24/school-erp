import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { ReportCardDesign } from '@/types'
import { Button, Dialog, Field, Input, Select, useToast } from '@/components/ui'
import { DEFAULT_DESIGN, reportCardsDocument, type CardData, type Header } from './print'

const TEMPLATES: { id: ReportCardDesign['template']; label: string; hint: string }[] = [
  { id: 'classic', label: 'Classic', hint: 'Board format, ruled tables' },
  { id: 'modern', label: 'Modern', hint: 'Brand header, summary tiles' },
  { id: 'compact', label: 'Compact', hint: 'Two per A4 page' },
]

/** Choose a report card layout, what it shows, and the principal’s signature, with a live print preview. */
export function ReportDesignDialog({ sample, data, onClose }: { sample?: CardData; data: { header: Header; term: 1 | 2 }; onClose: () => void }) {
  const { tenant } = useMe()
  const qc = useQueryClient()
  const toast = useToast()
  const [s, setS] = useState<ReportCardDesign>({ ...DEFAULT_DESIGN, ...tenant?.reportCard })
  // scale a true A4 page (794 px wide) to the preview column's width
  const box = useRef<HTMLDivElement>(null)
  const [k, setK] = useState(0.5)
  useEffect(() => {
    const el = box.current; if (!el) return
    const ro = new ResizeObserver(() => setK(Math.min(0.8, (el.clientWidth - 18) / 794)))
    ro.observe(el); return () => ro.disconnect()
  }, [])
  const save = useMutation({
    mutationFn: () => api.patch(`/tenants/${tenant!.id}`, { reportCard: s }),
    onSuccess: () => { toast('Report card design saved', 'success'); void qc.invalidateQueries(); onClose() },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const onSign = async (file?: File) => {
    if (!file) return
    try { setS((x) => ({ ...x, principalSign: undefined })); const url = await shrink(file); setS((x) => ({ ...x, principalSign: url })) } catch (e) { toast(errorMessage(e), 'error') }
  }
  const toggle = (k: 'showRank' | 'showAttendance' | 'showCoScholastic' | 'showGradingScale' | 'showPhoto', label: string) => (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1 text-[13px]"><span>{label}</span><input type="checkbox" checked={s[k]} onChange={(e) => setS({ ...s, [k]: e.target.checked })} className="size-4 accent-[var(--brand)]" /></label>
  )
  return (
    <Dialog open wide onClose={onClose} title="Report card design" description="Applies to every report card the school prints. Logo, motto and colour come from Settings → Branding."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Save design</Button></>}>
      <div className="grid gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <div className="space-y-4">
          <div><p className="mb-1.5 text-xs font-medium text-foreground/80">Layout</p>
            <div className="grid gap-1.5">{TEMPLATES.map((t) => <button key={t.id} type="button" aria-pressed={s.template === t.id} onClick={() => setS({ ...s, template: t.id })} className={cn('rounded-lg border px-3 py-2 text-start', s.template === t.id ? 'border-brand bg-brand-soft' : 'border-border-strong hover:bg-muted')}><span className="block text-[13px] font-semibold">{t.label}</span><span className="text-xs text-muted-foreground">{t.hint}</span></button>)}</div>
          </div>
          <div className="divide-y divide-border rounded-lg border border-border px-3">
            {toggle('showAttendance', 'Attendance')}{toggle('showRank', 'Rank in class')}{toggle('showCoScholastic', 'Co-scholastic grades')}{toggle('showGradingScale', 'Grading scale')}{toggle('showPhoto', 'Student photo')}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Marks scheme" hint="Preview updates after you save">{(id) => <Select id={id} value={s.scheme ?? ''} onChange={(e) => setS({ ...s, scheme: (e.target.value || undefined) as ReportCardDesign['scheme'] })}><option value="">As per board</option><option value="CBSE">CBSE (PT 10 + NB 5 + SE 5 + exam 80)</option><option value="ICSE">ICSE (internal 20 + exam 80)</option><option value="STATE">State board (FA 20 + SA 80)</option><option value="SIMPLE">Simple (tests 20 + exam 80)</option></Select>}</Field>
            <Field label="Grading">{(id) => <Select id={id} value={s.scale ?? 'BOARD'} onChange={(e) => setS({ ...s, scale: e.target.value as ReportCardDesign['scale'] })}><option value="BOARD">Board grades</option><option value="PERCENT">Percentages only</option></Select>}</Field>
          </div>
          <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border p-2.5 text-[13px]"><input type="checkbox" checked={!!s.primaryHpc} onChange={(e) => setS({ ...s, primaryHpc: e.target.checked })} className="mt-0.5 size-4 accent-[var(--brand)]" /><span><span className="block font-medium">Holistic progress card for nursery–Grade 5</span><span className="text-xs text-muted-foreground">NEP 2020 style: levels and what the child can do, activities and goals — no marks or ranks.</span></span></label>
          <Field label="Principal’s name">{(id) => <Input id={id} value={s.principalName} onChange={(e) => setS({ ...s, principalName: e.target.value })} placeholder="e.g. Dr. Anita Rao" />}</Field>
          <div><p className="mb-1.5 text-xs font-medium text-foreground/80">Principal’s signature</p>
            <label className="flex h-16 cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-border-strong bg-muted/40 hover:border-brand">
              {s.principalSign ? <img src={s.principalSign} alt="Signature" className="h-12 object-contain" /> : <span className="text-xs text-muted-foreground">Upload a scan (PNG with a clear background works best)</span>}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void onSign(e.target.files?.[0])} />
            </label>
            {s.principalSign && <button onClick={() => setS({ ...s, principalSign: undefined })} className="mt-1 text-xs text-danger hover:underline">Remove</button>}
          </div>
          <Field label="Footer note">{(id) => <Input id={id} maxLength={140} value={s.footerNote} onChange={(e) => setS({ ...s, footerNote: e.target.value })} placeholder="e.g. School reopens on 2 January" />}</Field>
          {!tenant?.logo && <p className="text-xs text-muted-foreground">Tip: <Link to="/settings" className="text-brand underline">add your school logo</Link> to show it on the card.</p>}
        </div>
        <div>
          <p className="mb-1.5 text-xs font-medium text-foreground/80">Preview{sample ? ` · ${sample.name}` : ''}</p>
          {sample ? (
            <div ref={box} className="h-[34rem] overflow-y-auto overflow-x-hidden rounded-lg border border-border bg-muted/40 p-2">
              {/* render a true A4 width (794 px) and scale it down so the preview matches print */}
              <div style={{ width: 794 * k, height: 1123 * k }} className="mx-auto overflow-hidden bg-white shadow-card">
                <iframe title="Report card preview" sandbox="" style={{ width: 794, height: 1123, transform: `scale(${k})`, transformOrigin: 'top left', border: 0 }} srcDoc={reportCardsDocument(s.template === 'compact' ? [sample, sample] : [sample], data, s, false)} />
              </div>
            </div>
          )
            : <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground">Choose a class with students to preview.</div>}
        </div>
      </div>
    </Dialog>
  )
}

async function shrink(file: File): Promise<string> {
  if (file.size > 5_000_000) throw new Error('Choose an image under 5 MB')
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('That file is not an image we can read')); i.src = url })
    const h = 80; const w = Math.min(320, Math.round((img.naturalWidth / img.naturalHeight) * h))
    const c = document.createElement('canvas'); c.width = w; c.height = h
    c.getContext('2d')!.drawImage(img, 0, 0, w, h)
    return c.toDataURL('image/png')
  } finally { URL.revokeObjectURL(url) }
}
