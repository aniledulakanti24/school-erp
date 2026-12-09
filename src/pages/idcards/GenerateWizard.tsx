import { useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, FolderArchive, ImageIcon, Loader2, Printer, ShoppingCart, Upload, Users, XCircle } from 'lucide-react'
import { api } from '@/lib/api'
import type { CardBatch, CardSectionInfo, RosterRow, RowResult } from '@/lib/apiTypes'
import { CARD_TEMPLATES, UPLOAD_COLUMNS } from '@/lib/idcards'
import { downloadTemplate, mimeFor, parseSheetFile, photoStem, readPhotoZip, toCardPhoto, type SheetRow } from '@/lib/sheet'
import { errorMessage } from '@/lib/queries'
import { useMe } from '@/lib/session'
import { appUrl, cn } from '@/lib/utils'
import type { CardTemplateId } from '@/types'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Field, Input, Progress, Tabs, useToast } from '@/components/ui'
import { IdCardBack, IdCardFront, ScaledCard, isPortrait, type CardData } from '@/components/IdCardView'

type Source = 'ROSTER' | 'EXCEL'

export function GenerateWizard({ onOrder }: { onOrder: (batch: CardBatch) => void }) {
  const { user, tenant } = useMe()
  const toast = useToast()
  const qc = useQueryClient()
  const [source, setSource] = useState<Source>('EXCEL')
  const [step, setStep] = useState<1 | 2 | 3>(1)
  // roster
  const [sectionIds, setSectionIds] = useState<string[]>([])
  const [onlyMissing, setOnlyMissing] = useState(true)
  // spreadsheet
  const [fileName, setFileName] = useState('')
  const [rows, setRows] = useState<SheetRow[]>([])
  const [results, setResults] = useState<RowResult[] | null>(null)
  const [sheetError, setSheetError] = useState('')
  const [photos, setPhotos] = useState<Record<string, string>>({})
  const [zipName, setZipName] = useState('')
  const [photoProgress, setPhotoProgress] = useState<{ done: number; total: number } | null>(null)
  const [filter, setFilter] = useState<'ALL' | 'ERROR' | 'WARN'>('ALL')
  // template
  const [templateId, setTemplateId] = useState<CardTemplateId>(tenant?.type === 'SCHOOL' ? 'CLASSIC' : 'CAMPUS')
  const [validUntil, setValidUntil] = useState('')
  const [name, setName] = useState('')
  const [batch, setBatch] = useState<CardBatch | null>(null)
  const sheetInput = useRef<HTMLInputElement>(null)
  const zipInput = useRef<HTMLInputElement>(null)

  const sections = useQuery({ queryKey: ['card-sections'], queryFn: () => api.get<CardSectionInfo[]>('/idcards/sections') })
  const roster = useQuery({
    queryKey: ['card-roster', sectionIds],
    queryFn: () => api.get<RosterRow[]>(`/idcards/roster?sectionIds=${sectionIds.join(',')}`),
    enabled: sectionIds.length > 0,
  })
  const rosterTargets = (roster.data ?? []).filter((r) => !onlyMissing || !r.hasCard)

  const validate = useMutation({
    mutationFn: (rs: SheetRow[]) => api.post<RowResult[]>('/idcards/validate', { rows: rs, photoNames: Object.keys(photos) }),
    onSuccess: setResults,
    onError: (e) => setSheetError(errorMessage(e)),
  })
  const generate = useMutation({
    mutationFn: () => {
      const usedPhotos: Record<string, string> = {}
      if (source === 'EXCEL') {
        rows.forEach((r, i) => {
          if (results?.[i]?.action === 'ERROR') return
          const key = (r.photo?.trim() ? r.photo.trim().toLowerCase().replace(/\.(jpe?g|png|webp)$/, '') : photoStem(r.admissionNo ?? ''))
          if (photos[key]) usedPhotos[key] = photos[key]
        })
      }
      return api.post<CardBatch>('/idcards/generate', {
        name: name || (source === 'EXCEL' ? fileName : `Roster — ${sections.data?.filter((s) => sectionIds.includes(s.id)).map((s) => s.name).join(', ')}`),
        source, templateId, validUntil: validUntil || undefined,
        learnerIds: source === 'ROSTER' ? rosterTargets.map((r) => r.learnerId) : undefined,
        rows: source === 'EXCEL' ? rows : undefined, photos: usedPhotos,
      })
    },
    onSuccess: (b) => {
      setBatch(b)
      setStep(3)
      toast(`${b.cardIds.length} e-ID cards generated and digitally signed`)
      for (const k of ['idcards', 'card-sections', 'card-batches', 'learners', 'credentials']) void qc.invalidateQueries({ queryKey: [k] })
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })

  async function onSheet(file?: File) {
    if (!file) return
    setSheetError('')
    setResults(null)
    try {
      const parsed = await parseSheetFile(file)
      if (parsed.missingRequired.length) throw new Error(`Missing required column(s): ${parsed.missingRequired.join(', ')}. Download the template to see the format.`)
      if (!parsed.rows.length) throw new Error('The sheet has a header but no learner rows.')
      setFileName(file.name.replace(/\.(xlsx|csv)$/i, ''))
      setRows(parsed.rows)
      validate.mutate(parsed.rows)
    } catch (e) {
      setSheetError(errorMessage(e))
      setRows([])
    }
  }

  async function onZip(file?: File) {
    if (!file) return
    setZipName(file.name)
    try {
      const entries = readPhotoZip(await file.arrayBuffer())
      if (!entries.length) throw new Error('No JPG, PNG or WebP images found in the ZIP')
      setPhotoProgress({ done: 0, total: entries.length })
      const out: Record<string, string> = {}
      for (const [i, e] of entries.entries()) {
        try {
          out[e.name.toLowerCase().replace(/\.(jpe?g|png|webp)$/, '')] = await toCardPhoto(new Blob([e.bytes as BlobPart], { type: mimeFor(e.name) }))
        } catch {
          /* unreadable image: skip */
        }
        if (i % 5 === 0) setPhotoProgress({ done: i + 1, total: entries.length })
      }
      setPhotos(out)
      setPhotoProgress(null)
      toast(`${Object.keys(out).length} photos ready`)
      if (rows.length) validate.mutate(rows)
    } catch (e) {
      setPhotoProgress(null)
      setZipName('')
      toast(errorMessage(e), 'error')
    }
  }

  const counts = useMemo(() => ({
    create: results?.filter((r) => r.action === 'CREATE').length ?? 0,
    update: results?.filter((r) => r.action === 'UPDATE').length ?? 0,
    error: results?.filter((r) => r.action === 'ERROR').length ?? 0,
    photos: results?.filter((r) => r.photo).length ?? 0,
    warn: results?.filter((r) => r.warnings.length).length ?? 0,
  }), [results])
  const readyCount = source === 'EXCEL' ? counts.create + counts.update : rosterTargets.length

  // sample data for the template preview
  const sample: CardData = useMemo(() => {
    const r = source === 'EXCEL' ? rows.find((_, i) => results?.[i]?.action !== 'ERROR') : undefined
    const ro = source === 'ROSTER' ? rosterTargets[0] : undefined
    const adm = r?.admissionNo ?? ro?.admissionNo ?? `${tenant?.shortName}/2026/0001`
    const photoKey = r ? (r.photo?.trim() ? r.photo.trim().toLowerCase().replace(/\.(jpe?g|png|webp)$/, '') : photoStem(adm)) : ''
    return {
      cardNo: `${tenant?.shortName}-L2026-00001`, templateId, validUntil: validUntil || `${new Date().getFullYear() + 1}-03-31`, status: 'ACTIVE', holderType: 'LEARNER',
      holder: {
        name: `${r?.firstName ?? ro?.firstName ?? 'Aarav'} ${r?.lastName ?? ro?.lastName ?? 'Sharma'}`.trim(), role: 'Student', line1: '', line2: r?.section ?? ro?.section ?? 'G3-A',
        idLabel: 'Adm. No', idValue: adm, photo: photos[photoKey],
        // real rows show only their own data; sample values appear only when there is no data yet
        ...(r || ro ? { bloodGroup: (r ?? ro)?.bloodGroup || undefined, guardianName: (r ?? ro)?.guardianName || undefined, guardianPhone: (r ?? ro)?.guardianPhone || undefined, address: (r ?? ro)?.address || undefined, apaarId: (r ?? ro)?.apaarId || undefined }
          : { bloodGroup: 'B+', guardianName: 'Rakesh Sharma', guardianPhone: '+91 98450 12345' }),
      },
    }
  }, [source, rows, results, rosterTargets, photos, templateId, validUntil, tenant])
  const inst = { name: tenant?.name ?? '', shortName: tenant?.shortName ?? '', city: tenant?.city ?? '', brandColor: tenant?.brandColor ?? '#0d9488', country: tenant?.country ?? '' }

  const shown = (results ?? []).filter((r) => filter === 'ALL' || (filter === 'ERROR' ? r.action === 'ERROR' : r.warnings.length > 0))

  if (step === 3 && batch) {
    return (
      <Card className="p-6">
        <div className="flex flex-wrap items-start gap-4">
          <CheckCircle2 className="size-10 text-success" />
          <div className="flex-1">
            <h2 className="text-xl font-semibold">{batch.cardIds.length} ID cards ready</h2>
            <p className="text-sm text-muted-foreground">“{batch.name}” · each card carries a QR code linked to a signed e-ID that anyone can verify.</p>
            <div className="mt-3 flex flex-wrap gap-2 text-sm">
              {batch.source === 'EXCEL' && <><Badge variant="success">{batch.stats.created} new learners</Badge><Badge variant="info">{batch.stats.updated} updated</Badge></>}
              <Badge variant="outline">{batch.stats.photos} photos</Badge>
              {batch.stats.skipped > 0 && <Badge variant="danger">{batch.stats.skipped} rows skipped</Badge>}
            </div>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          <a href={appUrl(`/idcards/print?batch=${batch.id}`)} target="_blank" rel="noreferrer"><Button><Printer />Print / save PDF</Button></a>
          {user.role === 'INST_ADMIN' && <Button variant="outline" onClick={() => onOrder(batch)}><ShoppingCart />Order printed cards</Button>}
          <Button variant="ghost" onClick={() => { setStep(1); setBatch(null); setRows([]); setResults(null); setPhotos({}); setZipName(''); setFileName('') }}>Generate another batch</Button>
        </div>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={source} onChange={(v) => { setSource(v); setStep(1) }} items={[
          { value: 'EXCEL', label: <span className="flex items-center gap-1.5"><FileSpreadsheet className="size-4" />Upload spreadsheet</span> },
          { value: 'ROSTER', label: <span className="flex items-center gap-1.5"><Users className="size-4" />From class roster</span> },
        ]} />
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className={cn('rounded-full px-2 py-0.5', step === 1 ? 'bg-brand text-brand-foreground' : 'bg-muted')}>1 Data</span>→
          <span className={cn('rounded-full px-2 py-0.5', step === 2 ? 'bg-brand text-brand-foreground' : 'bg-muted')}>2 Template</span>→
          <span className="rounded-full bg-muted px-2 py-0.5">3 Generate</span>
        </div>
      </div>

      {step === 1 && source === 'EXCEL' && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2"><FileSpreadsheet className="size-4 text-muted-foreground" />Student details (.xlsx or .csv)</CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">Required: {UPLOAD_COLUMNS.filter((c) => c.required).map((c) => c.header).join(', ')}.</p>
                </div>
                <Button size="sm" variant="outline" onClick={() => void downloadTemplate()}><Download />Template</Button>
              </CardHeader>
              <CardContent>
                <button type="button" onClick={() => sheetInput.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void onSheet(e.dataTransfer.files[0]) }}
                  className="flex w-full cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border p-6 text-sm hover:bg-muted">
                  <Upload className="size-6 text-muted-foreground" />
                  {fileName ? <span className="font-medium">{fileName} · {rows.length} rows</span> : <span>Drop the spreadsheet here or <b className="text-brand">browse</b></span>}
                </button>
                <input ref={sheetInput} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => { void onSheet(e.target.files?.[0]); e.target.value = '' }} />
                {sheetError && <p className="mt-3 flex items-start gap-2 text-sm text-danger"><XCircle className="mt-0.5 size-4 shrink-0" />{sheetError}</p>}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2"><FolderArchive className="size-4 text-muted-foreground" />Photos (.zip, optional)</CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">Name files by admission no. with / → - (e.g. <span className="font-mono">GPS-2026-0201.jpg</span>).</p>
                </div>
              </CardHeader>
              <CardContent>
                <button type="button" onClick={() => zipInput.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void onZip(e.dataTransfer.files[0]) }}
                  className="flex w-full cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border p-6 text-sm hover:bg-muted">
                  <ImageIcon className="size-6 text-muted-foreground" />
                  {photoProgress ? <span className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" />Resizing photos {photoProgress.done}/{photoProgress.total}…</span>
                    : zipName ? <span className="font-medium">{zipName} · {Object.keys(photos).length} photos</span> : <span>Drop a ZIP of photos or <b className="text-brand">browse</b></span>}
                </button>
                <input ref={zipInput} type="file" accept=".zip,application/zip" className="hidden" onChange={(e) => { void onZip(e.target.files?.[0]); e.target.value = '' }} />
                <p className="mt-2 text-xs text-muted-foreground">Photos are cropped to passport ratio (3:4) and compressed in your browser before upload.</p>
              </CardContent>
            </Card>
          </div>

          {validate.isPending && <Card className="flex items-center gap-2 p-4 text-sm"><Loader2 className="size-4 animate-spin" />Checking {rows.length} rows…</Card>}
          {results && (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="success">{counts.create} new</Badge>
                  <Badge variant="info">{counts.update} update</Badge>
                  <Badge variant="danger">{counts.error} with errors</Badge>
                  <Badge variant="outline">{counts.photos} photos matched</Badge>
                </div>
                <Tabs value={filter} onChange={setFilter} items={[{ value: 'ALL', label: 'All' }, { value: 'ERROR', label: `Errors (${counts.error})` }, { value: 'WARN', label: `Warnings (${counts.warn})` }]} />
              </CardHeader>
              <div className="max-h-[420px] overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-card"><tr className="text-xs uppercase text-muted-foreground"><th className="px-4 py-2 text-start">Row</th><th className="text-start">Learner</th><th className="text-start">Section</th><th className="text-start">Result</th><th className="px-4 text-start">Details</th></tr></thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.index} className="border-t border-border align-top">
                        <td className="px-4 py-2 tabular-nums text-muted-foreground">{r.index + 2}</td>
                        <td className="py-2"><p className="font-medium">{r.name || '—'}</p><p className="font-mono text-xs text-muted-foreground">{r.admissionNo}</p></td>
                        <td className="py-2">{r.sectionName ?? '—'}</td>
                        <td className="py-2">
                          <Badge variant={r.action === 'ERROR' ? 'danger' : r.action === 'CREATE' ? 'success' : 'info'}>{r.action === 'ERROR' ? 'skip' : r.action.toLowerCase()}</Badge>
                          {r.photo && <ImageIcon className="ms-1 inline size-3.5 text-success" aria-label="photo matched" />}
                        </td>
                        <td className="px-4 py-2 text-xs">
                          {r.errors.map((e) => <p key={e} className="text-danger">{e}</p>)}
                          {r.warnings.map((w) => <p key={w} className="text-warning">{w}</p>)}
                          {r.changes.length > 0 && <p className="text-muted-foreground">Updates: {r.changes.join(', ')}</p>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!shown.length && <EmptyState title="Nothing to show" />}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border p-4">
                <p className="text-xs text-muted-foreground">{counts.error ? `${counts.error} row(s) will be skipped — fix them in the sheet and upload again, or continue with the valid rows.` : 'All rows are valid.'}</p>
                <Button disabled={!readyCount} onClick={() => setStep(2)}>Continue with {readyCount} learners</Button>
              </div>
            </Card>
          )}
        </>
      )}

      {step === 1 && source === 'ROSTER' && (
        <Card>
          <CardHeader>
            <CardTitle>Choose sections</CardTitle>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--brand)]" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} />Only learners without an active card</label>
          </CardHeader>
          <CardContent>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {sections.data?.map((s) => (
                <label key={s.id} className={cn('flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm', sectionIds.includes(s.id) ? 'border-brand bg-brand-soft' : 'border-border hover:bg-muted')}>
                  <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={sectionIds.includes(s.id)} onChange={(e) => setSectionIds((x) => (e.target.checked ? [...x, s.id] : x.filter((y) => y !== s.id)))} />
                  <span className="flex-1"><span className="font-medium">{s.name}</span><span className="block text-xs text-muted-foreground">{s.learners} learners · {s.withCard} with card · {s.withPhoto} photos</span></span>
                </label>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <Button variant="ghost" size="sm" disabled={!roster.data?.length} onClick={() => void downloadTemplate((roster.data ?? []).map(({ learnerId: _l, hasCard: _h, hasPhoto: _p, ...r }) => { void _l; void _h; void _p; return r }), 'roster-for-id-cards.xlsx')}>
                <Download />Download roster to fill in photos / details
              </Button>
              <Button disabled={!rosterTargets.length} onClick={() => setStep(2)}>Continue with {rosterTargets.length} learners</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 2 && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto]">
          <Card>
            <CardHeader><CardTitle>Choose a template</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-2 sm:grid-cols-2">
                {CARD_TEMPLATES.map((t) => (
                  <button key={t.id} onClick={() => setTemplateId(t.id)} className={cn('cursor-pointer rounded-lg border p-3 text-start text-sm', templateId === t.id ? 'border-brand bg-brand-soft' : 'border-border hover:bg-muted')}>
                    <p className="font-medium">{t.name} <span className="text-xs font-normal text-muted-foreground">· {t.orientation.toLowerCase()}</span></p>
                    <p className="text-xs text-muted-foreground">{t.description}</p>
                    <p className="mt-1 text-[11px] text-brand">Best for {t.bestFor}</p>
                  </button>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Batch name">{(id) => <Input id={id} placeholder={source === 'EXCEL' ? fileName : 'e.g. Grade 3 — 2026–27'} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
                <Field label="Valid until" hint="Default: end of the academic year">{(id) => <Input id={id} type="date" min={new Date().toISOString().slice(0, 10)} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />}</Field>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="ghost" onClick={() => setStep(1)}>Back</Button>
                <Button loading={generate.isPending} onClick={() => generate.mutate()}>Generate {readyCount} cards</Button>
              </div>
              {generate.isPending && <Progress value={70} />}
              <p className="flex items-start gap-2 text-xs text-muted-foreground"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" />Generating replaces any active card of the same learner; the old card’s QR stops verifying.</p>
            </CardContent>
          </Card>
          <Card className="p-4">
            <p className="mb-3 text-sm font-medium">Preview</p>
            <div className={cn('flex gap-3', isPortrait(templateId) ? 'flex-row' : 'flex-col')}>
              <ScaledCard portrait={isPortrait(templateId)} width={isPortrait(templateId) ? 190 : 300}><IdCardFront card={sample} inst={inst} /></ScaledCard>
              <ScaledCard portrait={isPortrait(templateId)} width={isPortrait(templateId) ? 190 : 300}><IdCardBack card={sample} inst={inst} /></ScaledCard>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
