import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, FileSpreadsheet, Plus, Trash2, Upload } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { readGrid, writeTemplate } from '@/lib/sheet'
import { cn } from '@/lib/utils'
import { topicLabel } from '@/lib/topics'
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, useToast } from '@/components/ui'

type Bank = { topics: { id: string; name: string; count: number }[]; untagged: number; questions: { id: string; topicId: string | null; text: string; options: string[]; answer: string; explain: string; difficulty: string; addedBy: string }[] }
type Opt = { courseId: string; course: string; program: string }
const LETTERS = ['A', 'B', 'C', 'D']

/** Practice questions per topic: add one at a time or import a sheet. Children get these in “Practise now”. */
export default function QuestionBankPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const opts = useQuery({ queryKey: ['topics', ''], queryFn: () => api.get<{ options: Opt[] }>('/topics') })
  const [courseId, setCourseId] = useState('')
  const cid = courseId || opts.data?.options[0]?.courseId || ''
  const q = useQuery({ queryKey: ['question-bank', cid], queryFn: () => api.get<Bank>(`/question-bank?courseId=${cid}`), enabled: !!cid })
  const [topic, setTopic] = useState<string>('ALL')
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const tag = useMutation({ mutationFn: ({ id, topicId }: { id: string; topicId: string | null }) => api.patch(`/question-bank/${id}`, { topicId }), onSuccess: () => void qc.invalidateQueries({ queryKey: ['question-bank', cid] }) })
  const del = useMutation({ mutationFn: (id: string) => api.del(`/question-bank/${id}`), onSuccess: () => { toast('Question removed', 'success'); void qc.invalidateQueries({ queryKey: ['question-bank', cid] }) } })
  const d = q.data
  const shown = (d?.questions ?? []).filter((x) => topic === 'ALL' || (topic === 'NONE' ? !x.topicId || !d!.topics.some((t) => t.id === x.topicId) : x.topicId === topic))
  return (
    <>
      <PageHeader title="Question bank" crumbs={[{ label: 'Exams', to: '/exams' }, { label: 'Question bank' }]} description="Multiple-choice questions tagged to topics. When a child practises a weak topic, they get questions from here (Maths can also generate its own)."
        actions={cid && <><Button variant="outline" onClick={() => setImporting(true)}><Upload />Import from Excel</Button><Button onClick={() => setAdding(true)}><Plus />Add question</Button></>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Select aria-label="Subject" className="w-auto min-w-56" value={cid} onChange={(e) => { setCourseId(e.target.value); setTopic('ALL') }}>{opts.data?.options.map((o) => <option key={o.courseId} value={o.courseId}>{o.program} · {o.course}</option>)}</Select>
        {d && <span className="text-xs text-muted-foreground">{d.questions.length} questions · {d.topics.filter((t) => t.count >= 3).length} of {d.topics.length} topics have enough for practice (3+)</span>}
      </div>
      {!d ? <Skeleton className="h-96" /> : (
        <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <Card className="h-fit overflow-hidden">
            <ul className="divide-y divide-border text-[13px]">
              {[{ id: 'ALL', name: 'All topics', count: d.questions.length }, ...d.topics, ...(d.untagged ? [{ id: 'NONE', name: 'Not tagged yet', count: d.untagged }] : [])].map((t) => (
                <li key={t.id}><button onClick={() => setTopic(t.id)} className={cn('flex w-full items-center gap-2 px-3 py-2 text-start', topic === t.id ? 'bg-muted font-medium' : 'hover:bg-muted/50')}>
                  <span className="min-w-0 flex-1 truncate">{topicLabel(t.name)}</span>
                  <span className={cn('rounded px-1.5 text-[11px] tabular-nums', t.id === 'ALL' || t.id === 'NONE' ? 'bg-muted' : t.count >= 3 ? 'bg-success/10 text-success' : t.count ? 'bg-warning/10 text-warning' : 'bg-danger/10 text-danger')}>{t.count}</span>
                </button></li>))}
            </ul>
          </Card>
          <div className="space-y-2">
            {!shown.length ? <Card><EmptyState icon={<FileSpreadsheet />} title="No questions here yet" description="Add a few, or import a sheet — three per topic is enough to start practice." /></Card> : shown.slice(0, 60).map((x) => (
              <Card key={x.id} className="p-3">
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 text-[13px] font-medium">{x.text}</p>
                  <Badge variant="muted">{x.difficulty.toLowerCase()}</Badge>
                  <Button size="icon" variant="ghost" aria-label="Delete question" className="text-danger" onClick={() => confirm('Delete this question?') && del.mutate(x.id)}><Trash2 /></Button>
                </div>
                <ul className="mt-1.5 grid gap-1 text-xs sm:grid-cols-2">{x.options.map((o, i) => <li key={i} className={cn('rounded px-2 py-1', o === x.answer ? 'bg-success/10 font-medium text-success' : 'bg-muted/50')}>{LETTERS[i]}. {o}</li>)}</ul>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Select aria-label="Topic" className="h-7 w-auto text-xs" value={x.topicId && d.topics.some((t) => t.id === x.topicId) ? x.topicId : ''} onChange={(e) => tag.mutate({ id: x.id, topicId: e.target.value || null })}><option value="">Tag a topic…</option>{d.topics.map((t) => <option key={t.id} value={t.id}>{topicLabel(t.name)}</option>)}</Select>
                  <span>Added by {x.addedBy}</span>
                </div>
              </Card>))}
          </div>
        </div>
      )}
      {adding && d && <AddQuestion courseId={cid} topics={d.topics} defaultTopic={topic !== 'ALL' && topic !== 'NONE' ? topic : d.topics[0]?.id ?? ''} onClose={() => setAdding(false)} />}
      {importing && d && <ImportQuestions courseId={cid} topics={d.topics} onClose={() => setImporting(false)} />}
    </>
  )
}

function AddQuestion({ courseId, topics, defaultTopic, onClose }: { courseId: string; topics: Bank['topics']; defaultTopic: string; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [b, setB] = useState({ topicId: defaultTopic, text: '', options: ['', '', '', ''], answer: 0, explain: '', difficulty: 'MEDIUM' as 'EASY' | 'MEDIUM' | 'HARD' })
  const m = useMutation({ mutationFn: () => api.post<{ added: number; results: { ok: boolean; message: string }[] }>('/question-bank', { courseId, items: [{ ...b, options: b.options.filter((o) => o.trim()) }] }),
    onSuccess: (r) => { if (!r.added) { toast(r.results[0]?.message ?? 'Could not add', 'error'); return } toast('Question added', 'success'); void qc.invalidateQueries({ queryKey: ['question-bank', courseId] }); setB({ ...b, text: '', options: ['', '', '', ''], explain: '', answer: 0 }) },
    onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open wide onClose={onClose} title="Add a question" description="Saved questions stay open here so you can add several in a row." footer={<><Button variant="outline" onClick={onClose}>Done</Button><Button disabled={!b.text.trim() || b.options.filter((o) => o.trim()).length < 2} loading={m.isPending} onClick={() => m.mutate()}>Save question</Button></>}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Topic">{(id) => <Select id={id} value={b.topicId} onChange={(e) => setB({ ...b, topicId: e.target.value })}>{topics.map((t) => <option key={t.id} value={t.id}>{topicLabel(t.name)}</option>)}</Select>}</Field>
          <Field label="Difficulty">{(id) => <Select id={id} value={b.difficulty} onChange={(e) => setB({ ...b, difficulty: e.target.value as typeof b.difficulty })}><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option></Select>}</Field>
        </div>
        <Field label="Question">{(id) => <textarea id={id} rows={2} value={b.text} onChange={(e) => setB({ ...b, text: e.target.value })} className="w-full rounded-lg border border-border-strong bg-card px-3 py-2 text-sm" placeholder="e.g. Which part of the plant makes food?" />}</Field>
        <div className="grid gap-2 sm:grid-cols-2">{b.options.map((o, i) => (
          <label key={i} className={cn('flex items-center gap-2 rounded-lg border px-2 py-1.5', b.answer === i ? 'border-success bg-success/8' : 'border-border-strong')}>
            <input type="radio" name="answer" checked={b.answer === i} onChange={() => setB({ ...b, answer: i })} aria-label={`Option ${LETTERS[i]} is correct`} className="accent-[var(--brand)]" />
            <span className="w-4 text-xs font-semibold">{LETTERS[i]}</span>
            <input value={o} onChange={(e) => setB({ ...b, options: b.options.map((x, k) => (k === i ? e.target.value : x)) })} placeholder={i < 2 ? 'Required' : 'Optional'} className="min-w-0 flex-1 bg-transparent text-sm focus:outline-none" aria-label={`Option ${LETTERS[i]}`} />
          </label>))}</div>
        <p className="text-xs text-muted-foreground">Tick the correct option.</p>
        <Field label="Explanation shown after answering">{(id) => <Input id={id} value={b.explain} onChange={(e) => setB({ ...b, explain: e.target.value })} placeholder="e.g. Leaves make food using sunlight (photosynthesis)." />}</Field>
      </div>
    </Dialog>
  )
}

function ImportQuestions({ courseId, topics, onClose }: { courseId: string; topics: Bank['topics']; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [res, setRes] = useState<{ added: number; failed: number; results: { row: number; ok: boolean; message: string }[] } | null>(null)
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9ऀ-ॿ]/g, '')
  const load = async (file: File) => {
    try {
      const grid = await readGrid(file)
      const head = grid[0].map((h) => norm(h))
      const col = (...names: string[]) => head.findIndex((h) => names.some((n) => h.startsWith(n)))
      const c = { topic: col('topic', 'chapter'), q: col('question'), a: col('optiona', 'a'), b: col('optionb', 'b'), c: col('optionc', 'c'), d: col('optiond', 'd'), ans: col('answer', 'correct'), ex: col('explanation', 'explain'), diff: col('difficulty', 'level') }
      if (c.q < 0 || c.a < 0 || c.b < 0 || c.ans < 0) throw new Error('The sheet needs Question, Option A, Option B and Answer columns — download the template.')
      const items = grid.slice(1).map((r) => {
        const t = topics.find((x) => norm(x.name) === norm(r[c.topic] ?? '') || norm(topicLabel(x.name)) === norm(r[c.topic] ?? ''))
        const ansRaw = (r[c.ans] ?? '').trim().toUpperCase()
        const options = [r[c.a], r[c.b], c.c >= 0 ? r[c.c] : '', c.d >= 0 ? r[c.d] : ''].map((x) => x ?? '')
        const answer = LETTERS.indexOf(ansRaw) >= 0 ? LETTERS.indexOf(ansRaw) : options.findIndex((o) => o.trim().toLowerCase() === ansRaw.toLowerCase())
        const diff = (r[c.diff] ?? '').toUpperCase()
        return { topicId: t?.id ?? '', text: r[c.q] ?? '', options, answer, explain: c.ex >= 0 ? r[c.ex] : '', difficulty: (['EASY', 'MEDIUM', 'HARD'].includes(diff) ? diff : 'MEDIUM') as 'EASY' | 'MEDIUM' | 'HARD' }
      }).filter((x) => x.text.trim())
      const r = await api.post<NonNullable<typeof res>>('/question-bank', { courseId, items })
      setRes(r); void qc.invalidateQueries({ queryKey: ['question-bank', courseId] })
    } catch (e) { toast(errorMessage(e), 'error') }
  }
  const template = () => writeTemplate('question-bank-template.xlsx', 'Questions', [
    { header: 'Topic', required: true, example: topicLabel(topics[0]?.name ?? 'Fractions'), note: 'must match a topic name on the Topics & syllabus page' },
    { header: 'Question', required: true, example: 'Which fraction is bigger: 1/2 or 1/4?' },
    { header: 'Option A', required: true, example: '1/2' }, { header: 'Option B', required: true, example: '1/4' }, { header: 'Option C', example: 'They are equal' }, { header: 'Option D', example: '' },
    { header: 'Answer', required: true, example: 'A', note: 'A, B, C or D (or the exact option text)' },
    { header: 'Explanation', example: 'Halves are bigger pieces than quarters.' }, { header: 'Difficulty', example: 'Easy', note: 'Easy, Medium or Hard' },
  ], ['One question per row. Topic names must match this subject’s topic list.', 'Rows with problems are skipped and listed so you can fix them.'])
  return (
    <Dialog open wide onClose={onClose} title="Import questions" description="Excel (.xlsx) or CSV, read in your browser." footer={<Button onClick={onClose}>Done</Button>}>
      {!res ? (
        <div className="space-y-3">
          <button type="button" onClick={() => input.current?.click()} className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border-strong px-6 py-10 text-center hover:border-brand hover:bg-brand-soft/40">
            <Upload className="size-7 text-muted-foreground" /><span className="font-semibold">Choose a question sheet</span><span className="text-xs text-muted-foreground">Columns: Topic, Question, Option A–D, Answer, Explanation, Difficulty</span>
          </button>
          <input ref={input} type="file" accept=".xlsx,.csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = '' }} />
          <Button variant="outline" onClick={() => void template()}><Download />Download template</Button>
        </div>
      ) : (
        <div>
          <p className="mb-2 text-sm"><b>{res.added}</b> added{res.failed ? <>, <b className="text-danger">{res.failed}</b> skipped</> : ''}.</p>
          <ul className="max-h-72 space-y-1 overflow-y-auto text-xs">{res.results.filter((r) => !r.ok).map((r) => <li key={r.row} className="text-danger">Row {r.row + 1}: {r.message}</li>)}</ul>
        </div>
      )}
    </Dialog>
  )
}

