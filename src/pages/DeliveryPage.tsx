import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Mail, MessageCircle, RotateCw, Smartphone } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { MessageDelivery } from '@/types'
import { Badge, Button, Card, EmptyState, PageHeader, Progress, Select, Skeleton, Table, Td, Th, useToast } from '@/components/ui'

type Summary = { id: string; title: string; createdAt: string; channels: string[]; total: number; delivered: number; read: number; failed: number }
type Data = { summary: Summary[]; rows: MessageDelivery[]; totalRows: number; providers: Record<string, boolean> }
const TONE = { QUEUED: 'muted', SENT: 'info', DELIVERED: 'success', READ: 'success', FAILED: 'danger' } as const
const ICON = { EMAIL: <Mail className="size-4" />, SMS: <Smartphone className="size-4" />, WHATSAPP: <MessageCircle className="size-4" /> }

/** Delivery log for announcements sent by email, SMS (DLT templates) and WhatsApp — with failure reasons and retry. */
export default function DeliveryPage() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [ann, setAnn] = useState('')
  const [status, setStatus] = useState('')
  const [channel, setChannel] = useState('')
  const q = useQuery({ queryKey: ['deliveries', ann, status, channel], queryFn: () => api.get<Data>(`/messaging/deliveries?announcementId=${ann}&status=${status}&channel=${channel}`), placeholderData: (p) => p })
  const retry = useMutation({
    mutationFn: (announcementId: string) => api.post<{ retried: number; recovered: number }>('/messaging/deliveries/retry', { announcementId }),
    onSuccess: (r) => { toast(`Retried ${r.retried} · ${r.recovered} delivered on retry`); void qc.invalidateQueries({ queryKey: ['deliveries'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const d = q.data
  return (
    <>
      <PageHeader title="Message delivery" description="Every email, SMS and WhatsApp message sent with an announcement — sandbox mode, nothing leaves this browser" />
      {!d ? <Skeleton className="h-96" /> : (
        <>
          {(!d.providers.SMS || !d.providers.WHATSAPP) && (
            <Card className="mb-4 flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
              <span>{!d.providers.SMS && 'SMS gateway (DLT)'}{!d.providers.SMS && !d.providers.WHATSAPP && ' and '}{!d.providers.WHATSAPP && 'WhatsApp Business'} not connected — announcements on those channels are simulated.</span>
              <Link to="/marketplace" className="font-medium text-brand underline">Connect in Marketplace</Link>
            </Card>
          )}
          {!d.summary.length ? <Card><EmptyState title="No announcements sent beyond the app yet" description="Choose Email, SMS or WhatsApp when posting an announcement." /></Card> : (
            <div className="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {d.summary.map((s) => (
                <button key={s.id} onClick={() => setAnn(ann === s.id ? '' : s.id)} className={cn('cursor-pointer rounded-xl border bg-card p-4 text-start transition hover:shadow-sm', ann === s.id ? 'border-brand' : 'border-border')}>
                  <div className="flex items-start justify-between gap-2"><p className="line-clamp-1 font-medium">{s.title}</p><span className="flex gap-1 text-muted-foreground">{s.channels.map((c) => <span key={c}>{ICON[c as keyof typeof ICON]}</span>)}</span></div>
                  <p className="text-xs text-muted-foreground">{f.date(s.createdAt)} · {s.total} messages</p>
                  <Progress className="mt-3" value={(s.delivered / Math.max(1, s.total)) * 100} tone={s.failed / Math.max(1, s.total) > 0.05 ? 'warning' : 'success'} />
                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span>{Math.round((s.delivered / Math.max(1, s.total)) * 100)}% delivered · {s.read} read · <span className={s.failed ? 'text-danger' : ''}>{s.failed} failed</span></span>
                    {s.failed > 0 && <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); retry.mutate(s.id) }} loading={retry.isPending && retry.variables === s.id}><RotateCw />Retry</Button>}
                  </div>
                </button>
              ))}
            </div>
          )}
          <Card>
            <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
              <p className="flex-1 text-sm font-semibold">{d.totalRows} messages{ann && ' · filtered by announcement'}</p>
              <Select aria-label="Channel" className="w-auto" value={channel} onChange={(e) => setChannel(e.target.value)}><option value="">All channels</option><option value="EMAIL">Email</option><option value="SMS">SMS</option><option value="WHATSAPP">WhatsApp</option></Select>
              <Select aria-label="Status" className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{['DELIVERED', 'READ', 'SENT', 'FAILED'].map((s) => <option key={s} value={s}>{s.toLowerCase()}</option>)}</Select>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <thead><tr><Th>Recipient</Th><Th>Channel</Th><Th className="hidden md:table-cell">Template</Th><Th>Status</Th><Th className="hidden sm:table-cell">Attempts</Th></tr></thead>
                <tbody>{d.rows.slice(0, 100).map((r) => (
                  <tr key={r.id}>
                    <Td><p className="font-medium">{r.recipient}</p><p className="text-xs text-muted-foreground">{r.to}</p></Td>
                    <Td><span className="flex items-center gap-1.5">{ICON[r.channel]}{r.channel.toLowerCase()}</span></Td>
                    <Td className="hidden text-xs text-muted-foreground md:table-cell">{r.template}</Td>
                    <Td><Badge variant={TONE[r.status]}>{r.status.toLowerCase()}</Badge>{r.error && <p className="mt-0.5 text-xs text-danger">{r.error}</p>}</Td>
                    <Td className="hidden tabular-nums sm:table-cell">{r.attempts}</Td>
                  </tr>
                ))}</tbody>
              </Table>
            </div>
            {d.rows.length > 100 && <p className="p-3 text-center text-xs text-muted-foreground">Showing 100 of {d.totalRows} — filter to narrow down.</p>}
          </Card>
        </>
      )}
    </>
  )
}
