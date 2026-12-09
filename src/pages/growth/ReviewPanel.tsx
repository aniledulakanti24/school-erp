import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn } from '@/lib/utils'
import { Badge, Button, Card, useToast } from '@/components/ui'

export type Review = { required: boolean; approvedAt: string | null; by: string | null; hidden: string[]; tips: Record<string, string>; note: string }
type Focus = { topicId: string; subject: string; topic: string; pct: number; tips: string[] }

/** Staff: check, edit and approve what the family will see on this Growth page. */
export function ReviewPanel({ learnerId, firstName, focus, warnings, review }: { learnerId: string; firstName: string; focus: Focus[]; warnings: { text: string }[]; review: Review }) {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [hidden, setHidden] = useState<string[]>(review.hidden)
  const [tips, setTips] = useState<Record<string, string>>(review.tips)
  const [note, setNote] = useState(review.note)
  const save = useMutation({
    mutationFn: (approve: boolean) => api.put(`/insight-review/${learnerId}`, { hidden, tips, note, approve }),
    onSuccess: (_, approve) => { toast(approve ? `Shared with ${firstName}’s family` : 'Saved', 'success'); void qc.invalidateQueries({ queryKey: ['mastery', learnerId] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  return (
    <Card className="border-brand/30 p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <ShieldCheck className="size-4 text-brand" /><p className="flex-1 text-sm font-semibold">What the family sees</p>
        {review.approvedAt ? <Badge variant="success"><CheckCircle2 className="size-3" />Shared {f.date(review.approvedAt, { day: 'numeric', month: 'short' })} by {review.by}</Badge> : review.required ? <Badge variant="warning">Waiting for your review</Badge> : <Badge variant="muted">Shown automatically</Badge>}
      </div>
      {!focus.length ? <p className="text-[13px] text-muted-foreground">No focus areas right now.</p> : (
        <ul className="space-y-2">{focus.map((x) => { const off = hidden.includes(x.topicId); return (
          <li key={x.topicId} className={cn('rounded-lg border border-border p-2.5', off && 'opacity-60')}>
            <div className="flex items-center gap-2"><span className="min-w-0 flex-1 text-[13px]"><b>{x.topic}</b> <span className="text-muted-foreground">· {x.subject} · {Math.round(x.pct)}%</span></span>
              <Button size="sm" variant="ghost" onClick={() => setHidden((h) => (off ? h.filter((y) => y !== x.topicId) : [...h, x.topicId]))}>{off ? <><EyeOff />Hidden</> : <><Eye />Shown</>}</Button></div>
            {!off && <textarea aria-label={`Tip for ${x.topic}`} rows={2} value={tips[x.topicId] ?? x.tips[0]} onChange={(e) => setTips({ ...tips, [x.topicId]: e.target.value })} className="mt-1.5 w-full rounded-md border border-border-strong bg-card px-2 py-1.5 text-[13px]" />}
          </li>) })}</ul>
      )}
      {warnings.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Also shared: {warnings.map((w) => w.text).join(' · ')}</p>}
      <textarea aria-label="Note to the family" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={`A personal note to ${firstName}’s family (optional)`} className="mt-3 w-full rounded-md border border-border-strong bg-card px-2 py-1.5 text-[13px]" />
      <div className="mt-2 flex justify-end gap-2"><Button size="sm" variant="outline" loading={save.isPending && save.variables === false} onClick={() => save.mutate(false)}>Save</Button><Button size="sm" loading={save.isPending && save.variables === true} onClick={() => save.mutate(true)}><CheckCircle2 />{review.approvedAt ? 'Share again' : 'Approve & share'}</Button></div>
    </Card>
  )
}
