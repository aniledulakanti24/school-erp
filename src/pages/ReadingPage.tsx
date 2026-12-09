import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpenText, Mic, Play, Square, Timer } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage, useAcademics } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { ReadingRecord } from '@/types'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader, Select, Skeleton, useToast } from '@/components/ui'

type Passage = { id: string; language: string; grade: number; title: string; text: string }
type Row = { learnerId: string; name: string; records: ReadingRecord[]; latest: ReadingRecord | null }
const LEVEL = { LETTER: 'Letters', WORD: 'Words', PARAGRAPH: 'Paragraph', STORY: 'Story' }
type SR = { lang: string; continuous: boolean; interimResults: boolean; start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null }
const speechCtor = () => (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition
const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** Oral reading fluency (words correct per minute) with ASER-style levels. Manual mode works fully offline. */
export default function ReadingPage() {
  const { user } = useMe()
  const staff = user.role === 'INST_ADMIN' || user.role === 'FACULTY'
  return (
    <>
      <PageHeader title="Reading fluency" description="Words correct per minute and reading level — the foundational literacy check of NIPUN Bharat and ASER" />
      {staff ? <TeacherView /> : <MyProgress />}
    </>
  )
}

function MyProgress() {
  const f = useFormat()
  const q = useQuery({ queryKey: ['reading-mine'], queryFn: () => api.get<ReadingRecord[]>('/reading/mine') })
  if (!q.data) return <Skeleton className="h-48" />
  if (!q.data.length) return <Card><EmptyState icon={<BookOpenText />} title="No reading checks yet" /></Card>
  return <Card className="p-5"><ul className="space-y-2">{q.data.map((r) => <li key={r.id} className="flex items-center justify-between text-sm"><span>{f.date(r.date)}</span><span className="tabular-nums">{r.wcpm} words a minute · {r.accuracy}% accurate</span><Badge variant="info">{LEVEL[r.level]}</Badge></li>)}</ul></Card>
}

function TeacherView() {
  const { user } = useMe()
  const academics = useAcademics()
  const sections = (academics.data?.sections ?? []).filter((s) => s.learnerCount > 0 && (user.role === 'INST_ADMIN' || s.classTeacherId === user.personId) && ['PRE_PRIMARY', 'PRIMARY', 'MIDDLE'].includes(academics.data?.programs.find((p) => p.id === s.programId)?.level ?? ''))
  const [sid, setSid] = useState('')
  const sectionId = sid || sections[0]?.id || ''
  const rows = useQuery({ queryKey: ['reading', sectionId], queryFn: () => api.get<Row[]>(`/reading/section/${sectionId}`), enabled: !!sectionId })
  const passages = useQuery({ queryKey: ['passages'], queryFn: () => api.get<Passage[]>('/reading/passages') })
  const [learnerId, setLearnerId] = useState('')
  if (!sections.length) return <Card><EmptyState title="Reading checks are for primary and middle-school classes" /></Card>
  const learner = rows.data?.find((r) => r.learnerId === learnerId)
  return (
    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <Card className="self-start">
        <CardHeader><Select aria-label="Section" value={sectionId} onChange={(e) => { setSid(e.target.value); setLearnerId('') }}>{sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></CardHeader>
        <CardContent className="p-0">
          {!rows.data ? <Skeleton className="m-3 h-40" /> : (
            <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto">{rows.data.map((r) => (
              <li key={r.learnerId}><button onClick={() => setLearnerId(r.learnerId)} className={cn('flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-2 text-start text-sm hover:bg-muted', learnerId === r.learnerId && 'bg-brand-soft')}><span>{r.name}</span>{r.latest ? <span className="text-xs text-muted-foreground">{r.latest.wcpm} wcpm · {LEVEL[r.latest.level]}</span> : <Badge variant="muted">new</Badge>}</button></li>
            ))}</ul>
          )}
        </CardContent>
      </Card>
      {learner && passages.data ? <Assess key={learner.learnerId} row={learner} passages={passages.data} sectionId={sectionId} /> : <Card><EmptyState title="Choose a learner to start a reading check" /></Card>}
    </div>
  )
}

function Assess({ row, passages, sectionId }: { row: Row; passages: Passage[]; sectionId: string }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [pid, setPid] = useState(passages[1]?.id ?? passages[0].id)
  const p = passages.find((x) => x.id === pid)!
  const words = p.text.split(/\s+/)
  const [phase, setPhase] = useState<'ready' | 'reading' | 'end' | 'done'>('ready')
  const [errors, setErrors] = useState<Set<number>>(new Set())
  const [last, setLast] = useState<number | null>(null)
  const [start, setStart] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [consent, setConsent] = useState(false)
  const [heard, setHeard] = useState('')
  const recog = useRef<SR | null>(null)
  const canSpeech = !!speechCtor()
  useEffect(() => { if (phase !== 'reading') return; const t = setInterval(() => setElapsed(Math.round((Date.now() - start) / 1000)), 250); return () => clearInterval(t) }, [phase, start])
  useEffect(() => { if (phase === 'reading' && elapsed >= 60) stop() }) // standard one-minute probe
  const save = useMutation({
    mutationFn: (b: { wordsRead: number; errors: number; mode: 'MANUAL' | 'SPEECH' }) => api.post<ReadingRecord>('/reading', { learnerId: row.learnerId, passageId: p.id, seconds: Math.max(1, elapsed), ...b }),
    onSuccess: (r) => { toast(`${r.wcpm} words correct per minute · ${LEVEL[r.level]} level`); setPhase('done'); void qc.invalidateQueries({ queryKey: ['reading', sectionId] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const begin = (speech: boolean) => {
    setErrors(new Set()); setLast(null); setHeard(''); setStart(Date.now()); setElapsed(0); setPhase('reading')
    if (speech) {
      const C = speechCtor()!; const r = new C(); recog.current = r
      r.lang = p.language === 'hi' ? 'hi-IN' : 'en-IN'; r.continuous = true; r.interimResults = true
      r.onresult = (e) => setHeard(Array.from(e.results).map((x) => x[0].transcript).join(' '))
      r.onend = () => { recog.current = null }
      r.start()
    }
  }
  function stop() {
    if (recog.current) {
      recog.current.stop()
      // align heard words to the passage in order; unmatched passage words before the last match count as errors
      const said = heard.split(/\s+/).map(norm).filter(Boolean)
      let j = 0; let matched = 0; let lastIdx = -1
      words.forEach((w, i) => { const k = said.indexOf(norm(w), j); if (k >= 0 && k - j <= 3) { matched++; j = k + 1; lastIdx = i } })
      setPhase('done')
      save.mutate({ wordsRead: lastIdx + 1, errors: Math.max(0, lastIdx + 1 - matched), mode: 'SPEECH' })
      return
    }
    setPhase('end')
  }
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">{row.name}</CardTitle>
          <Select aria-label="Passage" className="w-auto" value={pid} disabled={phase === 'reading'} onChange={(e) => setPid(e.target.value)}>{passages.map((x) => <option key={x.id} value={x.id}>{x.language.toUpperCase()} · Grade {x.grade} · {x.title}</option>)}</Select>
        </div>
        {row.records.length > 0 && <p className="text-xs text-muted-foreground">History: {row.records.map((r) => `${f.date(r.date, { day: 'numeric', month: 'short' })} ${r.wcpm}`).join(' → ')} wcpm</p>}
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {phase !== 'reading' ? <>
            <Button onClick={() => begin(false)}><Play />Start (tap mistakes)</Button>
            {canSpeech && <Button variant="outline" disabled={!consent} onClick={() => begin(true)}><Mic />Start with speech recognition</Button>}
          </> : <Button variant="destructive" onClick={stop}><Square />Stop</Button>}
          <span className="ms-auto flex items-center gap-1 text-sm tabular-nums"><Timer className="size-4" />{elapsed}s / 60s</span>
        </div>
        {canSpeech && phase !== 'reading' && <label className="flex items-start gap-2 text-xs text-muted-foreground"><input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />I have the parent’s consent: speech recognition sends the child’s voice to the browser maker’s speech service (Google for Chrome). Manual mode keeps everything on this device.</label>}
        <p className={cn('leading-loose', p.language === 'hi' ? 'text-xl' : 'text-lg')} lang={p.language}>
          {words.map((w, i) => (
            <button key={i} disabled={phase !== 'reading' && phase !== 'end'}
              onClick={() => { if (phase === 'reading') setErrors((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n }); else if (phase === 'end') setLast(i) }}
              className={cn('me-1.5 rounded px-0.5', errors.has(i) && 'bg-danger/20 text-danger line-through', last !== null && i > last && 'opacity-30', last === i && 'ring-2 ring-brand', (phase === 'reading' || phase === 'end') && 'cursor-pointer hover:bg-muted')}>{w}</button>
          ))}
        </p>
        {phase === 'reading' && <p className="text-sm text-muted-foreground">Tap any word the child misreads or skips. Press Stop when they finish or at 60 seconds.{heard && <><br />Heard: “{heard.slice(-120)}”</>}</p>}
        {phase === 'end' && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3 text-sm">
            <span className="flex-1">Now tap the <b>last word</b> the child read. {errors.size} mistake(s) marked.</span>
            <Button disabled={last === null} loading={save.isPending} onClick={() => save.mutate({ wordsRead: last! + 1, errors: [...errors].filter((x) => x <= last!).length, mode: 'MANUAL' })}>Save result</Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
