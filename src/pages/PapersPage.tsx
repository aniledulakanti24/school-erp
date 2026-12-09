import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, FileText, Printer, ScanLine, Sparkles, Wand2 } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { fileToImageData, letter, sampleImage, scanSheet, sheetSvg, type ScanResult } from '@/lib/omr'
import type { BankQuestion, Bloom, OmrResult, QuestionPaper } from '@/types'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Field, Input, PageHeader, Select, Skeleton, Table, Tabs, Td, Th, useToast } from '@/components/ui'

type Cls = { sectionId: string; courseId: string; courseName: string; sectionName: string }
type Bank = { bank: { total: number; byType: Record<string, number>; units: string[]; byBloom: Record<Bloom, number> }; papers: QuestionPaper[] }
type PaperView = Omit<QuestionPaper, 'sets'> & {
  sets: { name: string; questions: (BankQuestion & { no: number })[] }[]; course?: { name: string; code: string }; section?: { name: string }; institution?: string
  learners: { id: string; rollNo: number; name: string }[]; results: OmrResult[]; assessments: { id: string; name: string; maxMarks: number }[]
}
const BLOOMS: Bloom[] = ['REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYSE', 'EVALUATE', 'CREATE']

const e = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function printHtml(title: string, body: string) {
  const w = window.open('', '_blank')
  if (!w) return
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${e(title)}</title><style>body{font-family:Arial,sans-serif;margin:24px;color:#111}h1{font-size:20px;text-align:center;margin:0}h2{font-size:15px;margin:18px 0 6px;border-bottom:1px solid #999}.meta{text-align:center;font-size:13px;margin:4px 0 14px}ol{padding-left:22px}li{margin:6px 0;font-size:14px}.m{float:right;color:#555}.opts{display:grid;grid-template-columns:1fr 1fr;gap:2px 18px;margin-top:3px;font-size:13px}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border:1px solid #999;padding:4px;text-align:center}.pb{page-break-after:always}svg{width:100%;height:auto}@page{size:A4;margin:12mm}</style></head><body>${body}<script>onload=()=>setTimeout(()=>print(),200)</script></body></html>`)
  w.document.close()
}

/** Blueprint-driven question papers (Sets A & B), answer keys and phone-camera OMR marking. */
export default function PapersPage() {
  const toast = useToast()
  const qc = useQueryClient()
  const classes = useQuery({ queryKey: ['lms-classes'], queryFn: () => api.get<{ groups: { classes: Cls[] }[] }>('/lms/classes') })
  const list = (classes.data?.groups ?? []).flatMap((g) => g.classes)
  const [key, setKey] = useState('')
  const cls = list.find((c) => `${c.sectionId}|${c.courseId}` === key) ?? list[0]
  const bank = useQuery({ queryKey: ['papers', cls?.sectionId, cls?.courseId], queryFn: () => api.get<Bank>(`/papers?sectionId=${cls!.sectionId}&courseId=${cls!.courseId}`), enabled: !!cls })
  const [spec, setSpec] = useState({ MCQ: 10, SHORT: 5, LONG: 2 })
  const [tiers, setTiers] = useState({ LOWER: 40, MIDDLE: 40, HIGHER: 20 })
  const [title, setTitle] = useState('Unit test')
  const [minutes, setMinutes] = useState(60)
  const [open, setOpen] = useState<string | null>(null)
  const gen = useMutation({
    mutationFn: () => api.post<QuestionPaper>('/papers', { sectionId: cls!.sectionId, courseId: cls!.courseId, title, minutes, tiers, spec: Object.entries(spec).map(([type, count]) => ({ type, count: Math.min(count, bank.data?.bank.byType[type] ?? 0) })).filter((x) => x.count > 0) }),
    onSuccess: (p) => { toast(`${p.totalMarks}-mark paper ready with Set A and Set B`); setOpen(p.id); void qc.invalidateQueries({ queryKey: ['papers'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  if (!classes.data) return <Skeleton className="h-96" />
  if (!cls) return <><PageHeader title="Question papers & OMR" /><Card><EmptyState title="No classes" description="You need a class with lessons to build a paper." /></Card></>
  const b = bank.data?.bank
  return (
    <>
      <PageHeader title="Question papers & OMR" description="Build balanced papers from the question bank, print Set A / Set B, and mark MCQs with a phone photo"
        actions={<Select aria-label="Class" className="w-auto min-w-64" value={`${cls.sectionId}|${cls.courseId}`} onChange={(e) => { setKey(e.target.value); setOpen(null) }}>{list.map((c) => <option key={`${c.sectionId}|${c.courseId}`} value={`${c.sectionId}|${c.courseId}`}>{c.sectionName} · {c.courseName}</option>)}</Select>} />
      {open ? <PaperDetail id={open} onBack={() => setOpen(null)} /> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-4">
            <Card>
              <CardHeader><CardTitle className="text-base">Question bank · {b?.total ?? '…'} questions</CardTitle></CardHeader>
              <CardContent className="flex flex-wrap gap-2 text-sm">
                {b && Object.entries(b.byType).map(([t, n]) => <Badge key={t} variant="outline">{t.toLowerCase()} {n}</Badge>)}
                {b && BLOOMS.map((x) => <Badge key={x} variant="muted">{x.toLowerCase()} {b.byBloom[x]}</Badge>)}
                {b && <p className="w-full text-xs text-muted-foreground">Units: {b.units.join(' · ')}</p>}
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">Papers</CardTitle></CardHeader>
              <CardContent className="p-0">
                {!bank.data?.papers.length ? <EmptyState icon={<FileText />} title="No papers yet" /> : (
                  <ul className="divide-y divide-border">{bank.data.papers.map((p) => (
                    <li key={p.id}><button onClick={() => setOpen(p.id)} className="flex w-full cursor-pointer items-center justify-between gap-2 px-5 py-3 text-start text-sm hover:bg-muted"><span><span className="font-medium">{p.title}</span><span className="block text-xs text-muted-foreground">{p.totalMarks} marks · {p.minutes} min · by {p.createdBy}</span></span><Badge variant="outline">Sets A/B</Badge></button></li>
                  ))}</ul>
                )}
              </CardContent>
            </Card>
          </div>
          <Card className="self-start">
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Wand2 className="size-4" />New paper</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <Field label="Title">{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
              <Field label="Time (minutes)">{(id) => <Input id={id} type="number" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />}</Field>
              <p className="text-sm font-medium">Questions per section</p>
              {(['MCQ', 'SHORT', 'LONG'] as const).map((t) => (
                <div key={t} className="flex items-center gap-2 text-sm"><span className="flex-1">{t === 'MCQ' ? 'Multiple choice (1 mark)' : t === 'SHORT' ? 'Short answer (2–3 marks)' : 'Long answer (5 marks)'}</span><Input aria-label={`${t} count`} type="number" min={0} max={b?.byType[t] ?? 0} className="w-20" value={Math.min(spec[t], b?.byType[t] ?? 0)} onChange={(e) => setSpec({ ...spec, [t]: Number(e.target.value) })} /><span className="w-10 text-xs text-muted-foreground">/{b?.byType[t] ?? 0}</span></div>
              ))}
              <p className="pt-1 text-sm font-medium">Thinking levels (Bloom’s) — share of marks</p>
              {(['LOWER', 'MIDDLE', 'HIGHER'] as const).map((t) => (
                <label key={t} className="block text-sm">
                  <span className="flex justify-between"><span>{t === 'LOWER' ? 'Remember & understand' : t === 'MIDDLE' ? 'Apply & analyse' : 'Evaluate & create'}</span><span className="tabular-nums">{tiers[t]}%</span></span>
                  <input type="range" min={0} max={100} step={5} className="w-full" value={tiers[t]} onChange={(e) => setTiers({ ...tiers, [t]: Number(e.target.value) })} aria-label={`${t} share`} />
                </label>
              ))}
              <p className="text-xs text-muted-foreground">NEP 2020 / CBSE guidance favours competency-based questions — aim for at least 40% apply-and-above.</p>
              <Button className="w-full" loading={gen.isPending} onClick={() => gen.mutate()}><Sparkles />Generate Set A & B</Button>
            </CardContent>
          </Card>
        </div>
      )}
    </>
  )
}

function PaperDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const f = useFormat()
  const [tab, setTab] = useState<'paper' | 'blueprint' | 'omr'>('paper')
  const [set, setSet] = useState('A')
  const q = useQuery({ queryKey: ['paper', id], queryFn: () => api.get<PaperView>(`/papers/${id}`) })
  if (!q.data) return <Skeleton className="h-96" />
  const p = q.data
  const s = p.sets.find((x) => x.name === set) ?? p.sets[0]
  const sections = (['MCQ', 'SHORT', 'LONG'] as const).map((t) => ({ t, qs: s.questions.filter((x) => x.type === t) })).filter((x) => x.qs.length)
  const header = `<h1>${e(p.institution)}</h1><p class="meta">${e(p.title)} · ${e(p.course?.name)} · ${e(p.section?.name)} · Set ${s.name}<br>Time: ${p.minutes} minutes · Maximum marks: ${p.totalMarks}</p>`
  const paperHtml = header + sections.map((sec, i) => `<h2>Section ${'ABC'[i]} — ${sec.t === 'MCQ' ? 'Multiple choice' : sec.t === 'SHORT' ? 'Short answer' : 'Long answer'} (${sec.qs.reduce((a, x) => a + x.marks, 0)} marks)</h2><ol start="${sec.qs[0].no}">${sec.qs.map((x) => `<li><span class="m">[${x.marks}]</span>${e(x.text)}${x.options ? `<div class="opts">${x.options.map((o, k) => `<span>(${'ABCD'[k]}) ${e(o)}</span>`).join('')}</div>` : ''}</li>`).join('')}</ol>`).join('')
  const keyHtml = header + `<h2>Answer key & marking scheme</h2><ol>${s.questions.map((x) => `<li><b>${x.options ? `(${'ABCD'[x.options.indexOf(x.answer)]}) ` : ''}${e(x.answer)}</b><br><small>${e(x.scheme)}</small></li>`).join('')}</ol>`
  return (
    <div>
      <Button variant="ghost" size="sm" className="mb-3" onClick={onBack}>← All papers</Button>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-lg font-semibold">{p.title}</h2><p className="text-sm text-muted-foreground">{p.totalMarks} marks · {p.minutes} min · {p.course?.name} · created {f.date(p.createdAt)}</p></div>
        <div className="flex gap-2">
          <Select aria-label="Set" className="w-auto" value={set} onChange={(e) => setSet(e.target.value)}>{p.sets.map((x) => <option key={x.name} value={x.name}>Set {x.name}</option>)}</Select>
          <Button variant="outline" onClick={() => printHtml(`${p.title} Set ${s.name}`, paperHtml)}><Printer />Paper</Button>
          <Button variant="outline" onClick={() => printHtml(`${p.title} key`, keyHtml)}><Printer />Key</Button>
        </div>
      </div>
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'paper', label: 'Questions' }, { value: 'blueprint', label: 'Blueprint' }, { value: 'omr', label: 'OMR marking' }]} />
      {tab === 'paper' && (
        <Card className="p-5">
          {sections.map((sec, i) => (
            <div key={sec.t} className="mb-5">
              <p className="mb-2 font-semibold">Section {'ABC'[i]} · {sec.t.toLowerCase()} · {sec.qs.reduce((a, x) => a + x.marks, 0)} marks</p>
              <ol className="space-y-2 text-sm">{sec.qs.map((x) => (
                <li key={x.id} className="rounded-lg border border-border p-3">
                  <div className="flex justify-between gap-2"><span><b>{x.no}.</b> {x.text}</span><span className="shrink-0 text-xs text-muted-foreground">[{x.marks}]</span></div>
                  {x.options && <div className="mt-1 grid gap-1 text-xs sm:grid-cols-2">{x.options.map((o, k) => <span key={k} className={o === x.answer ? 'font-medium text-success' : ''}>({'ABCD'[k]}) {o}</span>)}</div>}
                  <div className="mt-1 flex flex-wrap gap-1"><Badge variant="muted">{x.bloom.toLowerCase()}</Badge><Badge variant="outline">{x.difficulty.toLowerCase()}</Badge><Badge variant="outline">{x.unit}</Badge></div>
                </li>
              ))}</ol>
            </div>
          ))}
        </Card>
      )}
      {tab === 'blueprint' && (
        <Card className="overflow-x-auto">
          <Table>
            <thead><tr><Th>Unit</Th>{BLOOMS.map((b) => <Th key={b} className="text-center">{b.slice(0, 3)}</Th>)}<Th className="text-center">Total</Th></tr></thead>
            <tbody>
              {Object.entries(p.blueprint).map(([u, row]) => <tr key={u}><Td>{u}</Td>{BLOOMS.map((b) => <Td key={b} className="text-center tabular-nums">{row[b] || '—'}</Td>)}<Td className="text-center font-semibold tabular-nums">{Object.values(row).reduce((a, x) => a + x, 0)}</Td></tr>)}
              <tr className="font-semibold"><Td>Total</Td>{BLOOMS.map((b) => <Td key={b} className="text-center tabular-nums">{Object.values(p.blueprint).reduce((a, r) => a + r[b], 0) || '—'}</Td>)}<Td className="text-center tabular-nums">{p.totalMarks}</Td></tr>
            </tbody>
          </Table>
          <p className="p-4 text-xs text-muted-foreground">Set A shown. Set B covers the same blueprint with different questions where the bank allows.</p>
        </Card>
      )}
      {tab === 'omr' && <OmrPanel p={p} />}
    </div>
  )
}

function OmrPanel({ p }: { p: PaperView }) {
  const toast = useToast()
  const qc = useQueryClient()
  const mcqCount = p.sets[0].questions.filter((x) => x.type === 'MCQ').length
  const info = { institution: p.institution ?? '', title: p.title, course: p.course?.name ?? '', section: p.section?.name ?? '', questions: mcqCount }
  const [scan, setScan] = useState<ScanResult | null>(null)
  const [assessmentId, setAssessmentId] = useState('')
  const [busy, setBusy] = useState(false)
  const save = useMutation({
    mutationFn: (r: ScanResult) => api.post<OmrResult & { learnerName: string; pushed: boolean }>(`/papers/${p.id}/omr`, { rollNo: r.roll, set: r.set === 1 ? 'B' : 'A', answers: r.answers.map(letter), confidence: r.confidence, assessmentId: assessmentId || undefined }),
    onSuccess: (r) => { toast(`${r.learnerName}: ${r.score}/${r.max}${r.pushed ? ' · added to the gradebook' : ''}`); setScan(null); void qc.invalidateQueries({ queryKey: ['paper', p.id] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const read = async (img: ImageData) => { setBusy(true); try { setScan(scanSheet(img, mcqCount)) } finally { setBusy(false) } }
  const sample = async () => {
    const learner = p.learners[Math.floor(Math.random() * p.learners.length)]
    const set = p.sets[0]
    const mcqs = set.questions.filter((x) => x.type === 'MCQ')
    // a plausible student: mostly right, a few wrong, one blank
    const answers = mcqs.map((x, i) => (i === 3 ? null : Math.random() < 0.75 ? x.options!.indexOf(x.answer) : (x.options!.indexOf(x.answer) + 1) % 4))
    await read(await sampleImage(info, { roll: learner?.rollNo ?? 1, set: 0, answers }))
  }
  const name = (id: string) => p.learners.find((l) => l.id === id)?.name ?? id
  if (!mcqCount) return <Card><EmptyState title="This paper has no multiple-choice questions" description="OMR marks MCQs only." /></Card>
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ScanLine className="size-4" />Scan answer sheets</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <Button variant="outline" onClick={() => printHtml('OMR sheets', p.learners.map(() => `<div class="pb">${sheetSvg(info)}</div>`).join('') || sheetSvg(info))}><Printer />Print {p.learners.length || 1} blank sheets</Button>
          <Field label="Add scores to (optional)">{(id) => <Select id={id} value={assessmentId} onChange={(e) => setAssessmentId(e.target.value)}><option value="">Keep in this paper only</option>{p.assessments.map((a) => <option key={a.id} value={a.id}>{a.name} (scaled to {a.maxMarks})</option>)}</Select>}</Field>
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand px-3 py-2 font-medium text-brand-foreground"><Camera className="size-4" />Photograph a sheet<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={async (e) => { const fl = e.target.files?.[0]; e.target.value = ''; if (fl) await read(await fileToImageData(fl)) }} /></label>
            <Button variant="outline" loading={busy} onClick={() => void sample()}>Try a sample sheet</Button>
          </div>
          <p className="text-xs text-muted-foreground">Keep all four black corner squares in the photo. Reading happens on this device — the image is not uploaded.</p>
          {scan && (
            <div className="rounded-xl border border-border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">Roll {scan.roll ?? '?'} · {scan.roll ? name(p.learners.find((l) => l.rollNo === scan.roll)?.id ?? '') : 'unreadable'} · Set {scan.set === 1 ? 'B' : 'A'}</p>
                <Badge variant={scan.confidence > 0.6 ? 'success' : 'warning'}>confidence {Math.round(scan.confidence * 100)}%</Badge>
              </div>
              {scan.issues.map((x) => <p key={x} className="mt-1 text-xs text-warning">{x}</p>)}
              <div className="mt-2 grid grid-cols-5 gap-1 text-center text-xs sm:grid-cols-10">{scan.answers.map((a, i) => <span key={i} className="rounded bg-muted px-1 py-0.5"><span className="text-muted-foreground">{i + 1}</span> {letter(a) ?? '–'}</span>)}</div>
              <Button className="mt-3" disabled={!scan.roll} loading={save.isPending} onClick={() => save.mutate(scan)}>Save score</Button>
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Scanned · {p.results.length} of {p.learners.length}</CardTitle></CardHeader>
        <CardContent className="p-0">
          {!p.results.length ? <EmptyState title="No sheets scanned yet" /> : (
            <Table>
              <thead><tr><Th>Learner</Th><Th>Set</Th><Th className="text-end">Score</Th><Th className="text-end">Confidence</Th></tr></thead>
              <tbody>{p.results.map((r) => <tr key={r.id}><Td>{name(r.learnerId)}</Td><Td>{r.set}</Td><Td className="text-end tabular-nums">{r.score}/{r.max}</Td><Td className="text-end tabular-nums">{Math.round(r.confidence * 100)}%</Td></tr>)}</tbody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
