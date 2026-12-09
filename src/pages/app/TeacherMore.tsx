// Teacher app, “More” tab: enter marks, apply for leave, see cover periods, post a class photo, read absence notes.
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Camera, ChevronRight, ClipboardList, FileText, PencilLine, Plane, Repeat, Send, Sprout, Trophy } from 'lucide-react'
import { api } from '@/lib/api'
import type { ExamSheet, PendingMark } from '@/lib/apiTypes'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn, isoDate } from '@/lib/utils'
import type { LeaveType } from '@/types'
import { Badge, Skeleton, useToast } from '@/components/ui'
import { AppCard, AppEmpty, AppSection, Sheet } from './shared'

type Panel = null | { kind: 'marks'; p: PendingMark } | { kind: 'leave' } | { kind: 'photo' }
const input = 'h-11 w-full rounded-lg border border-border-strong bg-card px-3 text-sm'

export function TeacherMoreTab({ open }: { open: (p: Panel) => void }) {
  const f = useFormat()
  const exams = useQuery({ queryKey: ['exams'], queryFn: () => api.get<{ myPending: PendingMark[] }>('/exams') })
  const subs = useQuery({ queryKey: ['substitutions', 'mine'], queryFn: () => api.get<{ id: string; date: string; period: number; section?: string; course?: string; absentName: string; substituteId: string | null }[]>('/substitutions') })
  const notes = useQuery({ queryKey: ['absence-notes'], queryFn: () => api.get<{ id: string; learnerName: string; section: string; from: string; to: string; reason: string; by: string }[]>('/absence-notes') })
  const leave = useQuery({ queryKey: ['hr-leave'], queryFn: () => api.get<{ requests: { id: string; type: string; from: string; to: string; status: string }[]; balances: { type: string; available: number }[] }>('/hr/leave') })
  const pending = exams.data?.myPending ?? []
  return (
    <div className="space-y-5">
      <AppSection title={`Marks to enter${pending.length ? ` · ${pending.length}` : ''}`}>
        {!exams.data ? <Skeleton className="h-24" /> : !pending.length ? <AppEmpty icon={<ClipboardList />} text="All your mark sheets are done." /> : (
          <AppCard className="divide-y divide-border overflow-hidden">{pending.slice(0, 8).map((p) => (
            <button key={`${p.assessmentId}${p.sectionId}${p.courseId}`} onClick={() => open({ kind: 'marks', p })} className="flex w-full items-center gap-3 px-3 py-3 text-start hover:bg-muted/60">
              <span className="flex size-8 items-center justify-center rounded-lg bg-warning/10 text-warning"><PencilLine className="size-4" /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{p.courseName} · {p.sectionName}</span><span className="text-xs text-muted-foreground">{p.assessmentName}</span></span><ChevronRight className="size-4 text-muted-foreground" />
            </button>))}</AppCard>
        )}
      </AppSection>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => open({ kind: 'leave' })} className="flex flex-col items-start gap-1 rounded-xl border border-border bg-card p-3 text-start shadow-card"><Plane className="size-5 text-info" /><span className="text-sm font-medium">Apply for leave</span><span className="text-[11px] text-muted-foreground">{leave.data?.balances.find((b) => b.type === 'CASUAL')?.available ?? '—'} casual days left</span></button>
        <Link to="/growth/class" className="flex flex-col items-start gap-1 rounded-xl border border-border bg-card p-3 text-start shadow-card"><Sprout className="size-5 text-success" /><span className="text-sm font-medium">Class topic map</span><span className="text-[11px] text-muted-foreground">Who needs help with what</span></Link>
        <Link to="/activities" className="flex flex-col items-start gap-1 rounded-xl border border-border bg-card p-3 text-start shadow-card"><Trophy className="size-5 text-warning" /><span className="text-sm font-medium">Activities I coach</span><span className="text-[11px] text-muted-foreground">Attendance and ratings</span></Link>
        <button onClick={() => open({ kind: 'photo' })} className="flex flex-col items-start gap-1 rounded-xl border border-border bg-card p-3 text-start shadow-card"><Camera className="size-5 text-brand" /><span className="text-sm font-medium">Post a class photo</span><span className="text-[11px] text-muted-foreground">Only families who consented see it</span></button>
      </div>
      <AppSection title="Absence notes from parents">
        {!notes.data?.length ? <AppEmpty icon={<FileText />} text="No notes for your classes." /> : (
          <AppCard className="divide-y divide-border">{notes.data.slice(0, 8).map((n) => (
            <div key={n.id} className="px-3 py-2.5 text-sm"><p className="font-medium">{n.learnerName} <span className="text-xs font-normal text-muted-foreground">· {n.section}</span></p><p className="text-xs text-muted-foreground">{f.date(n.from, { day: 'numeric', month: 'short' })}{n.to !== n.from ? ` – ${f.date(n.to, { day: 'numeric', month: 'short' })}` : ''} · {n.reason} · from {n.by}</p></div>))}</AppCard>
        )}
      </AppSection>
      <AppSection title="Cover periods">
        {!subs.data?.length ? <AppEmpty icon={<Repeat />} text="No cover periods assigned to you." /> : (
          <AppCard className="divide-y divide-border">{subs.data.slice(0, 6).map((s) => (
            <div key={s.id} className="flex items-center gap-3 px-3 py-2.5 text-sm"><span className="w-14 text-xs text-muted-foreground">{f.date(s.date, { weekday: 'short', day: 'numeric' })}<br />P{s.period}</span><span className="min-w-0 flex-1"><span className="block font-medium">{s.section} · {s.course}</span><span className="text-xs text-muted-foreground">for {s.absentName}</span></span></div>))}</AppCard>
        )}
      </AppSection>
      {!!leave.data?.requests.length && (
        <AppSection title="My leave">
          <AppCard className="divide-y divide-border">{leave.data.requests.slice(0, 4).map((r) => <div key={r.id} className="flex items-center gap-3 px-3 py-2.5 text-sm"><span className="min-w-0 flex-1">{r.type.toLowerCase()} · {f.date(r.from, { day: 'numeric', month: 'short' })}{r.to !== r.from ? ` – ${f.date(r.to, { day: 'numeric', month: 'short' })}` : ''}</span><Badge variant={r.status === 'APPROVED' ? 'success' : r.status === 'REJECTED' ? 'danger' : 'warning'}>{r.status.toLowerCase()}</Badge></div>)}</AppCard>
        </AppSection>
      )}
    </div>
  )
}

export function TeacherPanel({ panel, onClose }: { panel: Panel; onClose: () => void }) {
  if (!panel) return null
  if (panel.kind === 'marks') return <MarksSheet p={panel.p} onClose={onClose} />
  if (panel.kind === 'leave') return <LeaveSheet onClose={onClose} />
  return <PhotoSheet onClose={onClose} />
}

function MarksSheet({ p, onClose }: { p: PendingMark; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['exam-sheet', p.assessmentId, p.sectionId, p.courseId], queryFn: () => api.get<ExamSheet>(`/exams/${p.assessmentId}/sheet?sectionId=${p.sectionId}&courseId=${p.courseId}`) })
  const [marks, setMarks] = useState<Record<string, string>>({})
  const max = q.data?.assessment.maxMarks ?? 100
  const val = (id: string) => marks[id] ?? (q.data?.sheet?.marks[id] == null ? '' : String(q.data.sheet.marks[id]))
  const bad = Object.entries(marks).filter(([, v]) => v !== '' && v.toUpperCase() !== 'AB' && !(Number(v) >= 0 && Number(v) <= max))
  const save = useMutation({
    mutationFn: () => api.put(`/exams/${p.assessmentId}/sheet`, { sectionId: p.sectionId, courseId: p.courseId, marks: Object.fromEntries((q.data?.learners ?? []).map((l) => { const v = val(l.id); return [l.id, v === '' || v.toUpperCase() === 'AB' ? null : Number(v)] })) }),
    onSuccess: () => { toast('Marks saved', 'success'); void qc.invalidateQueries({ queryKey: ['exams'] }); onClose() },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const filled = (q.data?.learners ?? []).filter((l) => val(l.id) !== '').length
  return (
    <Sheet title={`${p.courseName} · ${p.sectionName}`} onClose={onClose} footer={
      <button disabled={!q.data?.canEdit || bad.length > 0 || save.isPending} onClick={() => save.mutate()} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-[15px] font-semibold text-brand-foreground disabled:opacity-50">{save.isPending ? 'Saving…' : `Save marks · ${filled}/${q.data?.learners.length ?? 0}`}</button>}>
      {!q.data ? <Skeleton className="h-96" /> : (
        <>
          <p className="mb-3 text-xs text-muted-foreground">{p.assessmentName} · out of {max}. Type AB for absent. {!q.data.canEdit && <span className="text-warning">Marks entry is closed.</span>}</p>
          <ul className="space-y-1.5">{q.data.learners.map((l, i) => { const v = val(l.id); const wrong = v !== '' && v.toUpperCase() !== 'AB' && !(Number(v) >= 0 && Number(v) <= max); return (
            <li key={l.id} className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-1.5">
              <span className="w-6 text-xs tabular-nums text-muted-foreground">{l.rollNo}</span>
              <span className="min-w-0 flex-1 truncate text-sm">{l.firstName} {l.lastName}</span>
              <input aria-label={`Marks for ${l.firstName}`} inputMode="decimal" enterKeyHint="next" value={v} disabled={!q.data!.canEdit} onChange={(e) => setMarks((m) => ({ ...m, [l.id]: e.target.value }))}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (document.querySelectorAll<HTMLInputElement>('[aria-label^="Marks for"]')[i + 1])?.focus() } }}
                className={cn('h-10 w-20 rounded-lg border bg-background px-2 text-center text-sm tabular-nums', wrong ? 'border-danger text-danger' : 'border-border-strong')} />
            </li>) })}</ul>
        </>
      )}
    </Sheet>
  )
}

function LeaveSheet({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const tomorrow = isoDate(new Date(Date.now() + 86400_000))
  const [b, setB] = useState<{ type: LeaveType; from: string; to: string; reason: string }>({ type: 'CASUAL', from: tomorrow, to: tomorrow, reason: '' })
  const send = useMutation({ mutationFn: () => api.post('/hr/leave', b), onSuccess: () => { toast('Leave request sent to the principal', 'success'); void qc.invalidateQueries({ queryKey: ['hr-leave'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Sheet title="Apply for leave" onClose={onClose} footer={<button disabled={!b.reason.trim() || send.isPending} onClick={() => send.mutate()} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-[15px] font-semibold text-brand-foreground disabled:opacity-50"><Send className="size-4" />Send request</button>}>
      <div className="space-y-3">
        <select aria-label="Leave type" className={input} value={b.type} onChange={(e) => setB({ ...b, type: e.target.value as LeaveType })}>{(['CASUAL', 'SICK', 'EARNED', 'DUTY', 'UNPAID'] as LeaveType[]).map((x) => <option key={x} value={x}>{x.charAt(0) + x.slice(1).toLowerCase()} leave</option>)}</select>
        <div className="grid grid-cols-2 gap-2"><label className="text-xs text-muted-foreground">From<input type="date" className={input} value={b.from} onChange={(e) => setB({ ...b, from: e.target.value, to: e.target.value > b.to ? e.target.value : b.to })} /></label><label className="text-xs text-muted-foreground">To<input type="date" min={b.from} className={input} value={b.to} onChange={(e) => setB({ ...b, to: e.target.value })} /></label></div>
        <textarea aria-label="Reason" rows={3} className="w-full rounded-lg border border-border-strong bg-card px-3 py-2 text-sm" placeholder="Reason" value={b.reason} onChange={(e) => setB({ ...b, reason: e.target.value })} />
        <p className="text-xs text-muted-foreground">Your periods on these days are offered to colleagues for cover once the principal approves.</p>
      </div>
    </Sheet>
  )
}

function PhotoSheet({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const m = useQuery({ queryKey: ['moments', 'teacher'], queryFn: () => api.get<{ sections: { id: string; name: string }[]; sectionId: string }>('/moments') })
  const [sec, setSec] = useState('')
  const [caption, setCaption] = useState('')
  const [image, setImage] = useState('')
  const post = useMutation({ mutationFn: () => api.post('/moments', { sectionId: sec || m.data!.sectionId, caption, kind: 'PHOTO', image, learnerIds: [] }), onSuccess: () => { toast('Posted to the class feed', 'success'); void qc.invalidateQueries({ queryKey: ['moments'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  const pick = async (file?: File) => {
    if (!file) return
    const url = URL.createObjectURL(file)
    try {
      const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url })
      const w = Math.min(1024, img.naturalWidth); const h = Math.round((img.naturalHeight / img.naturalWidth) * w)
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(img, 0, 0, w, h)
      setImage(c.toDataURL('image/jpeg', 0.8))
    } catch { toast('That file is not an image we can read', 'error') } finally { URL.revokeObjectURL(url) }
  }
  return (
    <Sheet title="Post a class photo" onClose={onClose} footer={<button disabled={!image || !caption.trim() || post.isPending} onClick={() => post.mutate()} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-[15px] font-semibold text-brand-foreground disabled:opacity-50"><Send className="size-4" />Post</button>}>
      {!m.data ? <Skeleton className="h-64" /> : (
        <div className="space-y-3">
          <select aria-label="Class" className={input} value={sec || m.data.sectionId} onChange={(e) => setSec(e.target.value)}>{m.data.sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <label className="flex aspect-video cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-border-strong bg-muted/40">
            {image ? <img src={image} alt="Selected" className="size-full object-cover" /> : <span className="flex flex-col items-center gap-1 text-sm text-muted-foreground"><Camera className="size-6" />Take or choose a photo</span>}
            <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
          </label>
          <input aria-label="Caption" className={input} placeholder="Caption, e.g. Leaf printing in art class" value={caption} onChange={(e) => setCaption(e.target.value)} />
          <p className="text-xs text-muted-foreground">Photos are shared only with families of this class who gave photo consent. Faces of children without consent should not be in the picture.</p>
        </div>
      )}
    </Sheet>
  )
}
