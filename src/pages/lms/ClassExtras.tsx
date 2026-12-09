import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { unzipSync } from 'fflate'
import { BadgeCheck, BookOpen, CheckCircle2, Download, MessageSquarePlus, Package, Pin, RotateCcw, Sparkles, Target } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn, downloadFile } from '@/lib/utils'
import type { ForumThread } from '@/types'
import { Avatar, Badge, Button, Card, Dialog, EmptyState, Field, Input, Progress, Skeleton, Table, Td, Th, useToast } from '@/components/ui'

const area = 'w-full rounded-lg border border-border bg-card p-2 text-sm'

// ---------------- Discussion board ----------------
export function ForumTab({ sectionId, courseId, kid }: { sectionId: string; courseId: string; kid: boolean }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const key = ['forum', sectionId, courseId]
  const q = useQuery({ queryKey: key, queryFn: () => api.get<{ threads: ForumThread[]; canPost: boolean; canModerate: boolean }>(`/forum/${sectionId}/${courseId}`) })
  const [open, setOpen] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const [reply, setReply] = useState('')
  const done = () => void qc.invalidateQueries({ queryKey: key })
  const send = useMutation({ mutationFn: (id: string) => api.post(`/forum/threads/${id}/replies`, { body: reply }), onSuccess: () => { setReply(''); done() }, onError: (e) => toast(errorMessage(e), 'error') })
  const patch = useMutation({ mutationFn: ({ id, body }: { id: string; body: object }) => api.patch(`/forum/threads/${id}`, body), onSuccess: done, onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-60" />
  const thread = q.data.threads.find((t) => t.id === open)
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{kid ? 'Ask your teacher and friends!' : 'Questions and answers for this class. Teachers can pin and endorse answers.'}</p>
        {q.data.canPost && <Button onClick={() => setAsking(true)}><MessageSquarePlus />{kid ? 'Ask' : 'New question'}</Button>}
      </div>
      {!q.data.threads.length ? <Card><EmptyState title="No discussions yet" description="Be the first to ask a question." /></Card> : (
        <Card className="divide-y divide-border">
          {q.data.threads.map((t) => (
            <button key={t.id} onClick={() => setOpen(t.id)} className="flex w-full cursor-pointer items-start gap-3 p-4 text-start hover:bg-muted">
              <Avatar name={t.authorName} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">{t.pinned && <Pin className="size-3.5 text-brand" />}{t.title}{t.resolved && <Badge variant="success">answered</Badge>}</p>
                <p className="line-clamp-1 text-sm text-muted-foreground">{t.body}</p>
                <p className="mt-1 text-xs text-muted-foreground">{t.authorName} · {f.date(t.createdAt)} · {t.replies.length} repl{t.replies.length === 1 ? 'y' : 'ies'}</p>
              </div>
            </button>
          ))}
        </Card>
      )}
      {thread && (
        <Dialog open wide onClose={() => setOpen(null)} title={thread.title} description={`${thread.authorName} · ${f.date(thread.createdAt)}`}
          footer={<>
            {q.data.canModerate && <Button variant="outline" onClick={() => patch.mutate({ id: thread.id, body: { pinned: !thread.pinned } })}><Pin />{thread.pinned ? 'Unpin' : 'Pin'}</Button>}
            {(q.data.canModerate || thread.authorRole !== 'FACULTY') && q.data.canPost && <Button variant="outline" onClick={() => patch.mutate({ id: thread.id, body: { resolved: !thread.resolved } })}><CheckCircle2 />{thread.resolved ? 'Reopen' : 'Mark answered'}</Button>}
            <Button variant="outline" onClick={() => setOpen(null)}>Close</Button>
          </>}>
          <p className="whitespace-pre-wrap text-sm">{thread.body}</p>
          <ul className="mt-4 space-y-2">
            {thread.replies.map((r) => (
              <li key={r.id} className={cn('rounded-lg border p-3 text-sm', r.endorsed ? 'border-success/50 bg-success/5' : 'border-border')}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{r.authorName} {r.authorRole === 'FACULTY' && <Badge variant="info">teacher</Badge>} {r.endorsed && <Badge variant="success"><BadgeCheck className="me-1 size-3" />endorsed</Badge>}</span>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">{f.date(r.at)}{q.data!.canModerate && <button className="cursor-pointer text-brand underline" onClick={() => patch.mutate({ id: thread.id, body: { endorse: r.id } })}>{r.endorsed ? 'un-endorse' : 'endorse'}</button>}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap">{r.body}</p>
              </li>
            ))}
          </ul>
          {q.data.canPost && (
            <div className="mt-4 space-y-2">
              <textarea aria-label="Your reply" rows={3} className={area} placeholder="Write a reply — no phone numbers or emails, please." value={reply} onChange={(e) => setReply(e.target.value)} />
              <Button loading={send.isPending} disabled={!reply.trim()} onClick={() => send.mutate(thread.id)}>Reply</Button>
            </div>
          )}
        </Dialog>
      )}
      {asking && <AskDialog sectionId={sectionId} courseId={courseId} onClose={() => setAsking(false)} onDone={done} />}
    </>
  )
}

function AskDialog({ sectionId, courseId, onClose, onDone }: { sectionId: string; courseId: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const post = useMutation({ mutationFn: () => api.post(`/forum/${sectionId}/${courseId}`, { title, body }), onSuccess: () => { onDone(); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title="New question" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={post.isPending} onClick={() => post.mutate()}>Post</Button></>}>
      <Field label="Title">{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
      <Field label="Details" className="mt-3">{(id) => <textarea id={id} rows={5} className={area} value={body} onChange={(e) => setBody(e.target.value)} />}</Field>
    </Dialog>
  )
}

// ---------------- Adaptive path ----------------
type LearnerPath = { mode: 'learner'; mastery: { module: string; lessons: number; done: number; quiz: number | null; mastery: number }[]; steps: { kind: 'REVISE' | 'RETRY' | 'NEXT' | 'STRETCH'; title: string; why: string; lessonId?: string; quizId?: string }[] }
type ClassPath = { mode: 'class'; modules: string[]; grid: { learnerId: string; name: string; mastery: number[] }[]; average: number[] }
const STEP_ICON = { REVISE: <RotateCcw className="size-4" />, RETRY: <Target className="size-4" />, NEXT: <BookOpen className="size-4" />, STRETCH: <Sparkles className="size-4" /> }
const heat = (v: number) => (v >= 80 ? 'bg-success/25' : v >= 60 ? 'bg-success/10' : v >= 40 ? 'bg-warning/20' : 'bg-danger/20')

export function PathTab({ sectionId, courseId, onLesson, onQuiz }: { sectionId: string; courseId: string; onLesson: (id: string) => void; onQuiz: (id: string) => void }) {
  const q = useQuery({ queryKey: ['lms-path', sectionId, courseId], queryFn: () => api.get<LearnerPath | ClassPath>(`/lms/path/${sectionId}/${courseId}`) })
  if (!q.data) return <Skeleton className="h-60" />
  if (q.data.mode === 'class') {
    const d = q.data
    return (
      <Card className="overflow-x-auto">
        <p className="p-4 text-sm text-muted-foreground">Mastery per module (60% quiz score, 40% lessons completed). Quizzes are matched to the module whose lessons share their vocabulary.</p>
        <Table>
          <thead><tr><Th>Learner</Th>{d.modules.map((m) => <Th key={m} className="text-center">{m}</Th>)}</tr></thead>
          <tbody>
            <tr className="font-medium"><Td>Class average</Td>{d.average.map((v, i) => <Td key={i} className={cn('text-center tabular-nums', heat(v))}>{v}%</Td>)}</tr>
            {d.grid.map((g) => <tr key={g.learnerId}><Td>{g.name}</Td>{g.mastery.map((v, i) => <Td key={i} className={cn('text-center tabular-nums', heat(v))}>{v}%</Td>)}</tr>)}
          </tbody>
        </Table>
      </Card>
    )
  }
  const d = q.data
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Card className="p-4">
        <p className="mb-3 font-semibold">Your next steps</p>
        {!d.steps.length ? <EmptyState title="You’re all caught up" /> : (
          <ol className="space-y-2">
            {d.steps.map((s, i) => (
              <li key={i}>
                <button disabled={!s.lessonId && !s.quizId} onClick={() => (s.lessonId ? onLesson(s.lessonId) : s.quizId && onQuiz(s.quizId))} className="flex w-full cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-start hover:bg-muted disabled:cursor-default disabled:hover:bg-transparent">
                  <span className={cn('mt-0.5 rounded-full p-1.5', s.kind === 'REVISE' || s.kind === 'RETRY' ? 'bg-warning/15 text-warning' : s.kind === 'STRETCH' ? 'bg-info/15 text-info' : 'bg-brand-soft text-brand')}>{STEP_ICON[s.kind]}</span>
                  <span><span className="block text-sm font-medium">{s.title}</span><span className="block text-xs text-muted-foreground">{s.why}</span></span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </Card>
      <Card className="self-start p-4">
        <p className="mb-3 font-semibold">Mastery by module</p>
        <ul className="space-y-3">{d.mastery.map((m) => (
          <li key={m.module} className="text-sm">
            <div className="flex justify-between"><span>{m.module}</span><span className="tabular-nums">{m.mastery}%</span></div>
            <Progress value={m.mastery} tone={m.mastery >= 80 ? 'success' : m.mastery >= 60 ? 'brand' : 'warning'} className="mt-1" />
            <p className="mt-0.5 text-xs text-muted-foreground">{m.done}/{m.lessons} lessons · quiz {m.quiz === null ? 'not taken' : `${m.quiz}%`}</p>
          </li>
        ))}</ul>
      </Card>
    </div>
  )
}

// ---------------- xAPI learning record store + SCORM import ----------------
type Statement = { id: string; actor: { name: string }; verb: { display: Record<string, string> }; object: { definition: { name: Record<string, string | undefined> } }; result?: { score?: { raw: number; max?: number } }; timestamp: string }

export function ActivityTab({ sectionId, courseId }: { sectionId: string; courseId: string }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['xapi', sectionId, courseId], queryFn: () => api.get<{ version: string; statements: Statement[] }>(`/xapi/${sectionId}/${courseId}`) })
  const imp = useMutation({
    mutationFn: (b: object) => api.post<{ created: number }>('/scorm/import', b),
    onSuccess: (r) => { toast(`Imported ${r.created} activities as lessons`); void qc.invalidateQueries({ queryKey: ['lms-class', sectionId, courseId] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  async function readPackage(file: File) {
    try {
      if (file.size > 50 * 1024 * 1024) throw new Error('Package is larger than 50 MB')
      const files = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (x) => x.name.toLowerCase().endsWith('imsmanifest.xml') && x.originalSize < 2_000_000 })
      const entry = Object.values(files)[0]
      if (!entry) throw new Error('No imsmanifest.xml — not a SCORM package')
      const doc = new DOMParser().parseFromString(new TextDecoder().decode(entry), 'application/xml')
      const version = /2004/.test(doc.querySelector('schemaversion')?.textContent ?? '') ? 'SCORM 2004' : 'SCORM 1.2'
      const resources = Object.fromEntries([...doc.getElementsByTagNameNS('*', 'resource')].map((r) => [r.getAttribute('identifier'), r.getAttribute('href') ?? '']))
      const org = doc.getElementsByTagNameNS('*', 'organization')[0]
      const title = org?.getElementsByTagNameNS('*', 'title')[0]?.textContent?.trim() || file.name.replace(/\.zip$/i, '')
      const items = [...(org?.getElementsByTagNameNS('*', 'item') ?? [])].filter((i) => i.getAttribute('identifierref')).map((i) => ({ title: i.getElementsByTagNameNS('*', 'title')[0]?.textContent?.trim() ?? 'Activity', href: resources[i.getAttribute('identifierref')!] ?? '' }))
      imp.mutate({ sectionId, courseId, title, version, items })
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not read the package', 'error')
    }
  }
  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div><p className="flex items-center gap-2 font-semibold"><Package className="size-4" />SCORM packages</p><p className="text-sm text-muted-foreground">Import a SCORM 1.2 / 2004 .zip — each launchable activity (SCO) becomes a lesson.</p></div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-muted">
          {imp.isPending ? 'Importing…' : 'Import package'}<input type="file" accept=".zip" className="sr-only" onChange={(e) => { const x = e.target.files?.[0]; if (x) void readPackage(x); e.target.value = '' }} />
        </label>
      </Card>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
          <p className="text-sm font-semibold">Learning record store · xAPI {q.data?.version} · {q.data?.statements.length ?? 0} statements</p>
          {q.data && <Button size="sm" variant="outline" onClick={() => downloadFile(`xapi-${sectionId}-${courseId}.json`, JSON.stringify(q.data.statements, null, 2), 'application/json')}><Download />Export statements</Button>}
        </div>
        {!q.data ? <Skeleton className="m-3 h-40" /> : !q.data.statements.length ? <EmptyState title="No learning activity yet" /> : (
          <div className="max-h-[480px] overflow-auto">
            <Table>
              <thead><tr><Th>Actor</Th><Th>Verb</Th><Th>Activity</Th><Th>Result</Th><Th>When</Th></tr></thead>
              <tbody>{q.data.statements.slice(0, 200).map((s) => (
                <tr key={s.id}><Td>{s.actor.name}</Td><Td><Badge variant={s.verb.display['en-US'] === 'failed' ? 'danger' : s.verb.display['en-US'] === 'passed' || s.verb.display['en-US'] === 'completed' ? 'success' : 'muted'}>{s.verb.display['en-US']}</Badge></Td><Td>{s.object.definition.name['en-US']}</Td><Td className="tabular-nums">{s.result?.score ? `${s.result.score.raw}${s.result.score.max ? `/${s.result.score.max}` : ''}` : '—'}</Td><Td className="text-xs text-muted-foreground">{f.date(s.timestamp)}</Td></tr>
              ))}</tbody>
            </Table>
          </div>
        )}
      </Card>
    </div>
  )
}
