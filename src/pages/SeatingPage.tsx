import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Armchair, Printer, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import type { Iep } from '@/types'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Field, Input, PageHeader, Select, Skeleton, useToast } from '@/components/ui'

type Seat = { seat: string; learnerId: string; name: string; rollNo?: number; admissionNo?: string; section?: string; iep?: Iep['accommodations'] }
type Plan = { id: string; assessment?: string; date: string; session: 'FN' | 'AN'; rooms: { room: string; capacity: number; invigilatorNames: string[]; seats: Seat[] }[] }
type Data = { plans: Plan[]; assessments: { id: string; name: string; startDate: string }[]; duties: Record<string, number> }
const e = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const iepNote = (a?: Iep['accommodations']) => a ? [a.extraTimePct ? `+${a.extraTimePct}% time` : '', a.scribe ? 'scribe' : '', a.largePrint ? 'large print' : '', a.screenReader ? 'screen reader' : ''].filter(Boolean).join(', ') : ''

/** Exam seating plans that interleave sections, a resource room for support-plan learners, and fair invigilation duty. */
export default function SeatingPage() {
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['seating'], queryFn: () => api.get<Data>('/seating') })
  const [form, setForm] = useState({ assessmentId: '', date: new Date().toISOString().slice(0, 10), session: 'FN', perRoom: 30 })
  const make = useMutation({ mutationFn: () => api.post('/seating', { ...form, assessmentId: form.assessmentId || q.data?.assessments[0]?.id }), onSuccess: () => { toast('Seating plan ready'); void qc.invalidateQueries({ queryKey: ['seating'] }) }, onError: (er) => toast(errorMessage(er), 'error') })
  const del = useMutation({ mutationFn: (id: string) => api.del(`/seating/${id}`), onSuccess: () => void qc.invalidateQueries({ queryKey: ['seating'] }) })
  const print = (p: Plan) => {
    const w = window.open('', '_blank'); if (!w) return
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Seating</title><style>body{font-family:Arial;margin:20px}h1{font-size:18px}h2{font-size:15px;margin:16px 0 4px}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border:1px solid #999;padding:4px}.pb{page-break-after:always}</style></head><body>${p.rooms.map((r) => `<div class="pb"><h1>${e(p.assessment)} · ${e(p.date)} ${p.session === 'FN' ? 'Forenoon' : 'Afternoon'}</h1><h2>${e(r.room)} · Invigilators: ${e(r.invigilatorNames.join(', '))}</h2><table><tr><th>Seat</th><th>Admission no.</th><th>Name</th><th>Class</th><th>Support</th><th>Signature</th></tr>${r.seats.map((s) => `<tr><td>${e(s.seat)}</td><td>${e(s.admissionNo)}</td><td>${e(s.name)}</td><td>${e(s.section)}</td><td>${e(iepNote(s.iep))}</td><td></td></tr>`).join('')}</table></div>`).join('')}<script>onload=()=>print()</script></body></html>`)
    w.document.close()
  }
  if (!q.data) return <Skeleton className="h-96" />
  return (
    <>
      <PageHeader title="Exam seating & invigilation" description="Neighbours never share a class, support-plan learners get the resource room, and duties are spread fairly" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          {!q.data.plans.length ? <Card><EmptyState icon={<Armchair />} title="No seating plans yet" /></Card> : q.data.plans.map((p) => (
            <Card key={p.id}>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base">{p.assessment} · {f.date(p.date)} · {p.session === 'FN' ? 'forenoon' : 'afternoon'}</CardTitle>
                  <div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => print(p)}><Printer />Print room lists</Button><Button size="sm" variant="ghost" aria-label="Delete plan" onClick={() => del.mutate(p.id)}><Trash2 /></Button></div>
                </div>
                <p className="text-xs text-muted-foreground">{p.rooms.reduce((a, r) => a + r.seats.length, 0)} candidates · {p.rooms.length} rooms</p>
              </CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-2">
                {p.rooms.map((r) => (
                  <div key={r.room} className="rounded-lg border border-border p-3 text-sm">
                    <p className="font-medium">{r.room} · {r.seats.length} seats</p>
                    <p className="text-xs text-muted-foreground">Invigilators: {r.invigilatorNames.join(', ') || '—'}</p>
                    <div className="mt-2 grid grid-cols-6 gap-1">
                      {r.seats.slice(0, 36).map((s) => <span key={s.seat} title={`${s.seat} · ${s.name} · ${s.section}${s.iep ? ` · ${iepNote(s.iep)}` : ''}`} className={`truncate rounded px-1 py-0.5 text-center text-[10px] ${s.iep ? 'bg-info/20' : ['bg-brand-soft', 'bg-warning/15', 'bg-success/15', 'bg-muted'][(s.section?.charCodeAt(s.section.length - 1) ?? 0) % 4]}`}>{s.seat}</span>)}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">New plan</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <Field label="Assessment">{(id) => <Select id={id} value={form.assessmentId || q.data!.assessments[0]?.id} onChange={(ev) => setForm({ ...form, assessmentId: ev.target.value })}>{q.data!.assessments.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>}</Field>
              <Field label="Date">{(id) => <Input id={id} type="date" value={form.date} onChange={(ev) => setForm({ ...form, date: ev.target.value })} />}</Field>
              <Field label="Session">{(id) => <Select id={id} value={form.session} onChange={(ev) => setForm({ ...form, session: ev.target.value })}><option value="FN">Forenoon (periods 1–4)</option><option value="AN">Afternoon (periods 5–8)</option></Select>}</Field>
              <Field label="Seats per room">{(id) => <Input id={id} type="number" value={form.perRoom} onChange={(ev) => setForm({ ...form, perRoom: Number(ev.target.value) })} />}</Field>
              <Button className="w-full" loading={make.isPending} onClick={() => make.mutate()}>Create seating plan</Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Invigilation duties so far</CardTitle></CardHeader>
            <CardContent className="space-y-1 text-sm">{Object.entries(q.data.duties).sort((a, b) => b[1] - a[1]).map(([n, c]) => <div key={n} className="flex justify-between"><span>{n}</span><Badge variant="outline">{c}</Badge></div>)}{!Object.keys(q.data.duties).length && <p className="text-muted-foreground">None yet.</p>}</CardContent>
          </Card>
        </div>
      </div>
    </>
  )
}
