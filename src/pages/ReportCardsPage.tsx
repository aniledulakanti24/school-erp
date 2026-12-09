import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Palette, Printer } from 'lucide-react'
import { CO, DEFAULT_DESIGN, reportCardsDocument, type CardData, type Header } from './reportcards/print'
import { ReportDesignDialog } from './reportcards/DesignDialog'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import { KidPicker, useKids } from '@/components/KidPicker'
import { LearnerFace } from '@/components/ChildSwitcher'
import { CountUp, Ring, stagger } from '@/components/motion'
import { gradeTone, scoreTone, subjectEmoji } from '@/components/ReportCardView'
import { Badge, Button, Card, EmptyState, Field, PageHeader, Select, Skeleton, Tabs, useToast } from '@/components/ui'

type Data = { header: Header; term: 1 | 2; cards: CardData[]; sections?: { id: string; name: string }[]; sectionId?: string; canEditCo?: boolean }
const n = (x: number | null, absent?: boolean) => (absent ? 'AB' : x === null ? '—' : String(x))

/** CBSE-format report cards: Term 1 / Term 2 scholastic areas, co-scholastic grades, attendance, remarks — print a whole class at once. */
export default function ReportCardsPage() {
  const { user, tenant } = useMe()
  const [designing, setDesigning] = useState(false)
  const family = user.role === 'GUARDIAN' || user.role === 'STUDENT'
  const [sel, setSel] = useState<{ sectionId?: string; term: 1 | 2 }>({ term: 1 })
  const { kids } = useKids()
  const [kid, setKid] = useState('')
  const q = useQuery({ queryKey: ['report-cards', sel], queryFn: () => api.get<Data>(`/exams/report-cards?term=${sel.term}${sel.sectionId ? `&sectionId=${sel.sectionId}` : ''}`) })
  const [open, setOpen] = useState<string | null>(null)
  if (!q.data) return <Skeleton className="h-96" />
  const d = q.data
  const cards = family ? d.cards.filter((c) => c.learnerId === (kid || kids[0]?.id || d.cards[0]?.learnerId)) : d.cards
  const current = cards.find((c) => c.learnerId === open) ?? cards[0]
  const printAll = (list: CardData[]) => {
    const w = window.open('', '_blank'); if (!w) return
    w.document.write(reportCardsDocument(list, d, { ...DEFAULT_DESIGN, ...tenant?.reportCard }))
    w.document.close()
  }
  return (
    <>
      <PageHeader title="Report cards" crumbs={[{ label: 'Exams' }, { label: 'Report cards' }]} description={family ? 'Term report card in the CBSE format' : 'CBSE-format report cards for the whole class — check, add co-scholastic grades and remarks, then print'}
        actions={!family && <>{user.role === 'INST_ADMIN' && <Button variant="outline" onClick={() => setDesigning(true)}><Palette />Design</Button>}<Button disabled={!cards.length} onClick={() => printAll(cards)}><Printer />Print class ({cards.length})</Button></>} />
      {designing && <ReportDesignDialog sample={current} data={d} onClose={() => setDesigning(false)} />}
      <div className="mb-5 flex flex-wrap items-end gap-3">
        {!family && d.sections && <Field label="Class">{(id) => <Select id={id} value={d.sectionId} onChange={(e) => { setSel({ ...sel, sectionId: e.target.value }); setOpen(null) }}>{d.sections!.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>}
        <Tabs value={String(d.term) as '1' | '2'} onChange={(v) => setSel({ ...sel, term: Number(v) as 1 | 2 })} items={[{ value: '1', label: 'Term 1' }, { value: '2', label: 'Term 2' }]} />
      </div>
      {family && <KidPicker kids={kids} value={kid || kids[0]?.id || ''} onChange={setKid} />}
      {!cards.length ? <Card><EmptyState title="No report cards yet" description="Report cards appear once the term’s marks are published." /></Card> : (
        <div className={cn('grid gap-5', !family && 'lg:grid-cols-[16rem_minmax(0,1fr)]')}>
          {!family && (
            <Card className="h-fit overflow-hidden">
              <div className="border-b border-border px-4 py-3 text-[13px]"><span className="font-semibold">{cards.length} students</span><span className="text-muted-foreground"> · {cards.filter((c) => c.complete).length} complete</span></div>
              <ul className="max-h-[34rem] divide-y divide-border overflow-y-auto">{cards.map((c) => (
                <li key={c.learnerId}><button onClick={() => setOpen(c.learnerId)} className={cn('flex w-full items-center gap-2 px-4 py-2 text-start text-[13px]', current?.learnerId === c.learnerId ? 'bg-muted' : 'hover:bg-muted/50')}>
                  <span className="w-5 text-end tabular-nums text-muted-foreground">{c.rollNo}</span><span className="min-w-0 flex-1 truncate">{c.name}</span>
                  {c.pct !== null ? <span className="tabular-nums text-muted-foreground">{c.pct}%</span> : <Badge variant="outline">pending</Badge>}
                </button></li>))}</ul>
            </Card>
          )}
          {current && <CardView c={current} d={d} canEdit={!!d.canEditCo && !family} onPrint={() => printAll([current])} />}
        </div>
      )}
    </>
  )
}

function CardView({ c, d, canEdit, onPrint }: { c: CardData; d: Data; canEdit: boolean; onPrint: () => void }) {
  const cols = c.columns ?? [{ key: 'pt', label: 'Periodic test', max: 10 }, { key: 'notebook', label: 'Notebook', max: 5 }, { key: 'enrichment', label: 'Sub. enrichment', max: 5 }, { key: 'exam', label: 'Exam', max: 80 }]
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [remark, setRemark] = useState<string | null>(null)
  const save = useMutation({ mutationFn: (b: Record<string, string>) => api.put('/exams/coscholastic', { learnerId: c.learnerId, term: d.term, ...b }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['report-cards'] }) }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Card className="anim-rise overflow-hidden">
      <div className="flex flex-wrap items-center gap-4 border-b border-border/70 bg-gradient-to-br from-brand-soft to-brand-soft/30 px-5 py-4">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">{d.header.name} · {d.header.board} · Session {d.header.session}</p>
          <div className="mt-1 flex items-center gap-2.5"><LearnerFace name={c.name} className="size-9" /><p className="text-lg font-semibold">{c.name}</p></div>
          <p className="text-xs text-muted-foreground">Class {c.section} · Roll {c.rollNo} · Adm. {c.admissionNo} · DOB {f.date(c.dob)}{c.apaarId ? ` · APAAR ${c.apaarId}` : ''}</p>
          <p className="text-xs text-muted-foreground">Mother {c.mother || '—'} · Father {c.father || '—'}</p>
        </div>
        <div className="flex items-center gap-3 rounded-2xl bg-card/80 px-3 py-2 shadow-sm">{c.pct !== null && <Ring pct={c.pct} size={52} color="var(--brand)"><CountUp value={Math.round(c.pct)} /></Ring>}<div className="text-right">
          <p className="text-xs text-muted-foreground">Term {d.term} · {c.assessments.pt ?? '—'} + {c.assessments.exam ?? '—'}</p>
          <p className="text-2xl font-semibold tabular-nums">{c.pct ?? '—'}{c.pct !== null && '%'} {c.grade && <span className={cn('rounded-full px-2 py-0.5 align-middle text-xs font-semibold', gradeTone(c.grade))}>{c.grade}</span>}</p>
          {c.rank && <p className="text-xs text-muted-foreground">Rank {c.rank} in class</p>}</div>
        </div>
        <Button variant="outline" size="sm" onClick={onPrint}><Printer />Print</Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
            <th className="px-4 py-2 text-start font-medium">Scholastic area</th>{cols.map((k) => <th key={k.key} className="px-2 py-2 text-end font-medium">{k.key === 'exam' || k.key === 'sa' ? (d.term === 1 ? 'Half-yearly' : 'Annual') : k.label}<br /><span className="font-normal">{k.max}</span></th>)}<th className="px-2 py-2 text-end font-medium">Total<br /><span className="font-normal">100</span></th><th className="px-4 py-2 text-end font-medium">{c.grade === null && c.pct !== null ? '%' : 'Grade'}</th>
          </tr></thead>
          <tbody className="divide-y divide-border/70">{c.subjects.map((s, i) => (
            <tr key={s.code} className="anim-rise transition-colors hover:bg-brand-soft/30" style={stagger(i + 1)}><td className="px-4 py-2.5 font-medium"><span className="flex items-center gap-2.5"><span className="grid size-8 place-items-center rounded-lg bg-muted/60">{subjectEmoji(s.course)}</span>{s.course}</span></td>{cols.map((k) => { const v = s.parts ? s.parts[k.key] : (s as unknown as Record<string, number | null>)[k.key]; const ab = (k.key === 'pt' && s.ptAbsent) || ((k.key === 'exam' || k.key === 'sa') && s.examAbsent); return <td key={k.key} className={cn('px-2 py-2 text-end tabular-nums', ab && 'text-danger')}>{n(v ?? null, ab)}</td> })}<td className="px-2 py-2.5"><div className="ms-auto flex w-32 items-center gap-2"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">{s.total !== null && <div className={cn('anim-fill h-full rounded-full', scoreTone(s.total))} style={{ width: `${Math.min(100, s.total)}%`, ...stagger(i) }} />}</div><span className="w-9 text-end font-semibold tabular-nums">{n(s.total)}</span></div></td><td className="px-4 py-2 text-end">{s.grade ? <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', gradeTone(s.grade, !(s.grade.startsWith('E') || s.grade === 'Fail')))}>{s.grade}</span> : s.total !== null ? `${s.total}%` : '—'}</td></tr>))}
            <tr className="bg-brand-soft/50 font-semibold"><td className="px-4 py-3">Overall</td><td colSpan={cols.length} /><td className="px-2 py-2 text-end tabular-nums">{c.total ?? '—'}{c.total !== null && ` / ${c.max}`}</td><td className="px-4 py-2 text-end">{c.grade ?? '—'}</td></tr>
          </tbody>
        </table>
      </div>
      <div className="grid gap-px border-t border-border bg-border md:grid-cols-2">
        <div className="bg-card px-5 py-4">
          <p className="mb-2 text-xs font-medium text-muted-foreground">Co-scholastic areas (A–C)</p>
          <ul className="space-y-1.5 text-[13px]">{CO.map((x) => (
            <li key={x.key} className="flex items-center justify-between gap-3 rounded-xl px-2 py-1 hover:bg-muted/50"><span>{x.label}</span>
              {canEdit ? <Select aria-label={x.label} className="w-16" value={c.coScholastic?.[x.key] ?? ''} onChange={(e) => save.mutate({ [x.key]: e.target.value })}><option value="" disabled>—</option>{['A', 'B', 'C'].map((g) => <option key={g}>{g}</option>)}</Select> : <span className={cn('grid size-7 place-items-center rounded-full text-xs font-bold', c.coScholastic?.[x.key] === 'A' ? 'bg-success/15 text-success' : c.coScholastic?.[x.key] === 'B' ? 'bg-brand-soft text-brand' : c.coScholastic?.[x.key] ? 'bg-warning/15 text-warning' : 'bg-muted text-muted-foreground')}>{c.coScholastic?.[x.key] ?? '—'}</span>}
            </li>))}</ul>
        </div>
        <div className="space-y-3 bg-card px-5 py-4 text-[13px]">
          <div className="flex items-center gap-3 rounded-2xl bg-coral-soft/60 p-3">{c.attendance.total > 0 && <Ring pct={(c.attendance.present / c.attendance.total) * 100} size={44} color="var(--coral)"><CountUp value={Math.round((c.attendance.present / c.attendance.total) * 100)} /></Ring>}<div><p className="text-xs text-muted-foreground">Attendance</p><p className="font-semibold tabular-nums">{c.attendance.present} / {c.attendance.total} days</p></div></div>
          {c.result && <div className="flex justify-between"><span className="text-muted-foreground">Result</span><span className="font-medium">{c.result}</span></div>}
          <div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">Class teacher’s remarks</p>
            {canEdit ? <textarea aria-label="Remarks" className="min-h-16 w-full rounded-md border border-border-strong bg-card p-2 text-[13px]" value={remark ?? c.remark} onChange={(e) => setRemark(e.target.value)} onBlur={() => { if (remark !== null && remark !== c.remark) { save.mutate({ remark }); toast('Remark saved') } }} /> : <p className="rounded-2xl rounded-tl-sm bg-brand-soft/60 p-3">{c.remark || '—'}</p>}
          </div>
          <p className="text-xs text-muted-foreground">Class teacher: {c.classTeacher || '—'}</p>
        </div>
      </div>
      {!c.complete && <p className="border-t border-border px-5 py-2 text-xs text-warning">Some marks for this term are not entered or published yet.</p>}
    </Card>
  )
}

