import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Save, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import type { ExamRow, PendingMark } from '@/lib/apiTypes'
import { errorMessage } from '@/lib/queries'
import { cn } from '@/lib/utils'
import { topicLabel } from '@/lib/topics'
import { Badge, Button, Card, EmptyState, Field, PageHeader, Select, Skeleton, useToast } from '@/components/ui'

type Q = { no: number; topicId: string; max: number }
type Data = { assessment: { id: string; name: string; maxMarks: number; status: string }; canEdit: boolean; topics: { id: string; name: string }[]; questions: Q[]; learners: { id: string; name: string; rollNo: number }[]; marks: Record<string, (number | null)[]>; totals: Record<string, number | null> }

/** Marks per question, each question tagged to a topic. Totals flow into the normal mark sheet and report cards. */
export default function QuestionMarksPage() {
  const [p, setP] = useSearchParams()
  const qc = useQueryClient()
  const toast = useToast()
  const exams = useQuery({ queryKey: ['exams'], queryFn: () => api.get<{ items: ExamRow[]; myPending: PendingMark[] }>('/exams') })
  const classes = useQuery({ queryKey: ['mastery-class', ''], queryFn: () => api.get<{ options: { sectionId: string; section: string; courseId: string; course: string }[] }>('/mastery-class') })
  const a = p.get('a') ?? exams.data?.items.find((x) => x.status === 'MARKS_ENTRY')?.id ?? exams.data?.items[0]?.id ?? ''
  const section = p.get('section') ?? classes.data?.options[0]?.sectionId ?? ''
  const course = p.get('course') ?? classes.data?.options.find((o) => o.sectionId === section)?.courseId ?? ''
  const q = useQuery({ queryKey: ['exam-questions', a, section, course], queryFn: () => api.get<Data>(`/exams/${a}/questions?sectionId=${section}&courseId=${course}`), enabled: !!(a && section && course) })
  const [qs, setQs] = useState<Q[] | null>(null)
  const [edits, setEdits] = useState<Record<string, (string)[]>>({})
  const key = `${a}|${section}|${course}`
  const [loadedKey, setLoadedKey] = useState('')
  if (q.data && loadedKey !== key) { setLoadedKey(key); setQs(null); setEdits({}) }
  const questions = qs ?? q.data?.questions ?? []
  const total = questions.reduce((s, x) => s + x.max, 0)
  const cell = (lid: string, i: number) => edits[lid]?.[i] ?? (q.data?.marks[lid]?.[i] == null ? '' : String(q.data.marks[lid][i]))
  const rowTotal = (lid: string) => questions.reduce((s, _, i) => s + (Number(cell(lid, i)) || 0), 0)
  const bad = useMemo(() => (q.data?.learners ?? []).some((l) => questions.some((qq, i) => { const v = cell(l.id, i); return v !== '' && !(Number(v) >= 0 && Number(v) <= qq.max) })), [edits, questions, q.data]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = useMutation({
    mutationFn: () => api.put(`/exams/${a}/questions`, { sectionId: section, courseId: course, questions, marks: Object.fromEntries(q.data!.learners.map((l) => [l.id, questions.map((_, i) => { const v = cell(l.id, i); return v === '' ? null : Number(v) })])) }),
    onSuccess: () => { toast('Marks saved. Topic results and the mark sheet are updated.', 'success'); setEdits({}); void qc.invalidateQueries() },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const setQ = (i: number, patch: Partial<Q>) => setQs(questions.map((x, k) => (k === i ? { ...x, ...patch } : x)))
  const move = (e: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) => {
    const go = (rr: number, cc: number) => (document.querySelector(`[data-cell="${rr}-${cc}"]`) as HTMLInputElement | null)?.focus()
    if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); go(r + 1, c) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); go(r - 1, c) }
    else if (e.key === 'ArrowRight' && e.currentTarget.selectionStart === e.currentTarget.value.length) { go(r, c + 1) }
    else if (e.key === 'ArrowLeft' && e.currentTarget.selectionStart === 0) { go(r, c - 1) }
  }
  return (
    <>
      <PageHeader title="Question-wise marks" crumbs={[{ label: 'Exams', to: '/exams' }, { label: 'Question-wise marks' }]} description="Tag each question to a topic once, then enter marks per question. Enter moves down; arrows move across."
        actions={q.data?.canEdit && <Button disabled={bad || Math.abs(total - (q.data?.assessment.maxMarks ?? 0)) > 0.01} loading={save.isPending} onClick={() => save.mutate()}><Save />Save marks</Button>} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Test">{(id) => <Select id={id} value={a} onChange={(e) => setP({ a: e.target.value, section, course })}>{exams.data?.items.map((x) => <option key={x.id} value={x.id}>{x.name}{x.status === 'MARKS_ENTRY' ? ' (open)' : x.status === 'PUBLISHED' ? ' (published)' : ''}</option>)}</Select>}</Field>
        <Field label="Class · subject">{(id) => <Select id={id} value={`${section}|${course}`} onChange={(e) => { const [s, c] = e.target.value.split('|'); setP({ a, section: s, course: c }) }}>{classes.data?.options.map((o) => <option key={`${o.sectionId}|${o.courseId}`} value={`${o.sectionId}|${o.courseId}`}>{o.section} · {o.course}</option>)}</Select>}</Field>
        {q.data && <Badge variant={Math.abs(total - q.data.assessment.maxMarks) > 0.01 ? 'danger' : 'success'}>Questions total {total} / {q.data.assessment.maxMarks}</Badge>}
        {q.data && !q.data.canEdit && <Badge variant="muted">{q.data.assessment.status === 'PUBLISHED' ? 'Published — read only' : 'Marks entry not open'}</Badge>}
      </div>
      {!q.data ? (q.error ? <Card><EmptyState title="Can’t open this sheet" description={errorMessage(q.error)} /></Card> : <Skeleton className="h-96" />) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-[13px]">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr><th className="sticky start-0 bg-muted px-3 py-2 text-start font-medium">Question</th>{questions.map((x, i) => (
                <th key={i} className="min-w-24 px-1 py-2 font-medium">
                  <div className="flex items-center justify-center gap-1">Q{x.no}{q.data!.canEdit && questions.length > 1 && <button aria-label={`Remove Q${x.no}`} onClick={() => setQs(questions.filter((_, k) => k !== i).map((y, k) => ({ ...y, no: k + 1 })))} className="text-muted-foreground hover:text-danger"><Trash2 className="size-3" /></button>}</div>
                  <select aria-label={`Topic for Q${x.no}`} disabled={!q.data!.canEdit} value={x.topicId} onChange={(e) => setQ(i, { topicId: e.target.value })} className="mt-1 w-24 truncate rounded border border-border-strong bg-card px-1 py-0.5 text-[11px]">{q.data!.topics.map((t) => <option key={t.id} value={t.id}>{topicLabel(t.name)}</option>)}</select>
                  <input aria-label={`Max marks for Q${x.no}`} disabled={!q.data!.canEdit} type="number" min={0.5} step={0.5} value={x.max} onChange={(e) => setQ(i, { max: Number(e.target.value) || 0 })} className="mt-1 w-14 rounded border border-border-strong bg-card px-1 py-0.5 text-center text-[11px]" />
                </th>))}
                <th className="px-2 py-2 font-medium">{q.data.canEdit && <Button size="sm" variant="ghost" onClick={() => setQs([...questions, { no: questions.length + 1, topicId: q.data!.topics[0]?.id ?? '', max: 1 }])}><Plus />Q</Button>}<span className="block">Total</span></th></tr>
            </thead>
            <tbody className="divide-y divide-border">{q.data.learners.map((l, r) => { const t = rowTotal(l.id); return (
              <tr key={l.id}>
                <td className="sticky start-0 bg-card px-3 py-1.5"><span className="me-2 tabular-nums text-muted-foreground">{l.rollNo}</span>{l.name}</td>
                {questions.map((x, i) => { const v = cell(l.id, i); const wrong = v !== '' && !(Number(v) >= 0 && Number(v) <= x.max); return (
                  <td key={i} className="px-1 py-1 text-center"><input data-cell={`${r}-${i}`} aria-label={`${l.name} Q${x.no}`} disabled={!q.data!.canEdit} inputMode="decimal" value={v}
                    onChange={(e) => setEdits((m) => { const row = [...(m[l.id] ?? questions.map((_, k) => cell(l.id, k)))]; row[i] = e.target.value; return { ...m, [l.id]: row } })} onKeyDown={(e) => move(e, r, i)}
                    className={cn('h-8 w-14 rounded border bg-background text-center tabular-nums', wrong ? 'border-danger text-danger' : 'border-border-strong')} /></td>) })}
                <td className="px-2 py-1 text-center font-semibold tabular-nums">{t}<span className="block text-[10px] font-normal text-muted-foreground">sheet {q.data!.totals[l.id] ?? '—'}</span></td>
              </tr>) })}</tbody>
          </table>
        </Card>
      )}
    </>
  )
}
