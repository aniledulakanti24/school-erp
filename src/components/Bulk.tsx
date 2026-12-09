import { useState, type ReactNode } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Mail, MessageCircle, MessageSquareText, X } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { cn } from '@/lib/utils'
import { Button, Dialog, Field, Input, useToast } from './ui'

/** Floating bar shown while rows are selected: count, actions, clear. */
export function BulkBar({ count, total, onSelectAll, onClear, children }: { count: number; total?: number; onSelectAll?: () => void; onClear: () => void; children: ReactNode }) {
  if (!count) return null
  return (
    <div role="toolbar" aria-label="Actions for selected rows" className="sticky bottom-4 z-20 mx-auto mt-3 flex w-fit max-w-full flex-wrap items-center gap-2 rounded-xl border border-border-strong bg-card px-3 py-2 shadow-pop">
      <span className="rounded-md bg-brand px-2 py-0.5 text-[13px] font-semibold text-brand-foreground tabular-nums">{count}</span>
      <span className="text-[13px] font-medium">selected</span>
      {onSelectAll && total !== undefined && total > count && <button onClick={onSelectAll} className="text-[13px] font-medium text-brand hover:underline">Select all {total.toLocaleString()}</button>}
      <span className="mx-1 h-5 w-px bg-border" />
      {children}
      <Button size="icon" variant="ghost" aria-label="Clear selection" onClick={onClear}><X /></Button>
    </div>
  )
}

const CHANNELS = [{ id: 'SMS', label: 'SMS', icon: <MessageSquareText /> }, { id: 'WHATSAPP', label: 'WhatsApp', icon: <MessageCircle /> }, { id: 'EMAIL', label: 'Email', icon: <Mail /> }] as const

/** Message the parents of selected learners, or selected staff. Sending is simulated in the demo and logged under Message delivery. */
export function BulkMessageDialog({ learnerIds, staffIds, onClose }: { learnerIds?: string[]; staffIds?: string[]; onClose: () => void }) {
  const toast = useToast()
  const n = (learnerIds?.length ?? 0) + (staffIds?.length ?? 0)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [channels, setChannels] = useState<string[]>(['SMS', 'WHATSAPP'])
  const send = useMutation({
    mutationFn: () => api.post<{ recipients: number; messages: number; noContact: number }>('/bulk/message', { learnerIds, staffIds, subject, body, channels }),
    onSuccess: (r) => { toast(`Sent to ${r.recipients} ${learnerIds?.length ? 'parents' : 'people'} (${r.messages} messages)${r.noContact ? ` · ${r.noContact} without a parent contact` : ''}`, 'success'); onClose() },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  return (
    <Dialog open onClose={onClose} title={learnerIds?.length ? `Message parents of ${n} learner${n === 1 ? '' : 's'}` : `Message ${n} staff`} description="Delivery is simulated in this demo and recorded under Message delivery."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!body.trim() || !channels.length} loading={send.isPending} onClick={() => send.mutate()}>Send</Button></>}>
      <div className="space-y-3">
        <div><p className="mb-1.5 text-xs font-medium text-foreground/80">Send by</p>
          <div className="flex flex-wrap gap-1.5">{CHANNELS.map((c) => { const on = channels.includes(c.id); return <button key={c.id} type="button" aria-pressed={on} onClick={() => setChannels((x) => on ? x.filter((y) => y !== c.id) : [...x, c.id])} className={cn('flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[13px] font-medium [&_svg]:size-4', on ? 'border-brand bg-brand-soft text-brand' : 'border-border-strong text-muted-foreground hover:bg-muted')}>{c.icon}{c.label}</button> })}</div>
        </div>
        <Field label="Subject (email only)">{(id) => <Input id={id} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. PTM on Saturday" />}</Field>
        <Field label="Message" hint={`${body.length} characters${body.length > 160 ? ' · longer than one SMS' : ''}`}>{(id) => <textarea id={id} rows={5} value={body} onChange={(e) => setBody(e.target.value)} className="w-full rounded-lg border border-border-strong bg-card px-3 py-2 text-sm focus:outline-2 focus:outline-brand" placeholder="Dear parent, …" />}</Field>
      </div>
    </Dialog>
  )
}
