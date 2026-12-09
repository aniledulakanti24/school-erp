import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Globe2, GraduationCap, HeartHandshake, MapPin, Search } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import type { Alumnus, MentorshipRequest } from '@/types'
import { Avatar, Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, StatCard, useToast } from '@/components/ui'

type Req = MentorshipRequest & { alumnusName?: string; learnerName: string }
type Data = { alumni: Alumnus[]; requests: Req[]; stats: { total: number; mentors: number; countries: number } }
const TONE = { PENDING: 'warning', ACCEPTED: 'success', DECLINED: 'muted' } as const

/** Alumni directory with mentorship requests (learners ask; the alumni office relays the mentor's answer). */
export default function AlumniPage() {
  const { user } = useMe()
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [q, setQ] = useState('')
  const data = useQuery({ queryKey: ['alumni', q], queryFn: () => api.get<Data>(`/alumni?q=${encodeURIComponent(q)}`), placeholderData: (p) => p })
  const [ask, setAsk] = useState<Alumnus | null>(null)
  const answer = useMutation({
    mutationFn: ({ id, status, reply }: { id: string; status: string; reply: string }) => api.patch(`/mentorship/${id}`, { status, reply }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['alumni'] }),
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const d = data.data
  return (
    <>
      <PageHeader title="Alumni network" description={user.role === 'STUDENT' ? 'Find a mentor among graduates of your institution' : 'Alumni relations and mentorship'} />
      {!d ? <Skeleton className="h-96" /> : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <StatCard label="Alumni" value={d.stats.total} icon={<GraduationCap />} />
            <StatCard label="Open to mentoring" value={d.stats.mentors} icon={<HeartHandshake />} tone="success" />
            <StatCard label="Countries" value={d.stats.countries} icon={<Globe2 />} tone="info" />
          </div>
          {d.requests.length > 0 && (
            <Card className="mb-4 p-4">
              <p className="mb-2 text-sm font-semibold">{user.role === 'INST_ADMIN' ? 'Mentorship requests' : 'Your mentorship requests'}</p>
              <ul className="space-y-2">
                {d.requests.map((r) => (
                  <li key={r.id} className="rounded-lg border border-border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{user.role === 'INST_ADMIN' ? `${r.learnerName} → ` : ''}{r.alumnusName} · {r.topic}</span>
                      <span className="flex items-center gap-2 text-xs text-muted-foreground">{f.date(r.createdAt)}<Badge variant={TONE[r.status]}>{r.status.toLowerCase()}</Badge></span>
                    </div>
                    <p className="mt-1 text-muted-foreground">{r.message}</p>
                    {r.reply && <p className="mt-1">↳ {r.reply}</p>}
                    {user.role === 'INST_ADMIN' && r.status === 'PENDING' && (
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" onClick={() => answer.mutate({ id: r.id, status: 'ACCEPTED', reply: `${r.alumnusName} will reach out by email this week.` })}>Mentor accepted</Button>
                        <Button size="sm" variant="outline" onClick={() => answer.mutate({ id: r.id, status: 'DECLINED', reply: 'The mentor is unavailable right now.' })}>Declined</Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <div className="relative mb-4 max-w-md">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Search alumni" className="ps-9" placeholder="Search by name, company, city or skill" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {!d.alumni.length ? <Card><EmptyState title="No alumni match" /></Card> : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {d.alumni.map((a) => (
                <Card key={a.id} className="flex flex-col p-4">
                  <div className="flex items-start gap-3">
                    <Avatar name={a.name} />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{a.name}</p>
                      <p className="text-sm">{a.title}, {a.company}</p>
                      <p className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="size-3" />{a.city}, {a.country} · {a.program} {a.batch}</p>
                    </div>
                  </div>
                  <p className="mt-2 flex-1 text-sm text-muted-foreground">{a.bio}</p>
                  <div className="mt-2 flex flex-wrap gap-1">{a.skills.map((s) => <Badge key={s} variant="outline">{s}</Badge>)}</div>
                  {user.role === 'STUDENT' && (a.mentor ? <Button size="sm" variant="soft" className="mt-3" onClick={() => setAsk(a)}><HeartHandshake className="size-4" />Ask for mentorship</Button> : <p className="mt-3 text-xs text-muted-foreground">Not mentoring right now</p>)}
                </Card>
              ))}
            </div>
          )}
        </>
      )}
      {ask && <AskDialog a={ask} onClose={() => setAsk(null)} />}
    </>
  )
}

function AskDialog({ a, onClose }: { a: Alumnus; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [topic, setTopic] = useState(a.skills[0] ?? '')
  const [message, setMessage] = useState('')
  const send = useMutation({
    mutationFn: () => api.post(`/alumni/${a.id}/mentorship`, { topic, message }),
    onSuccess: () => { toast('Request sent to the alumni office'); void qc.invalidateQueries({ queryKey: ['alumni'] }); onClose() },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  return (
    <Dialog open onClose={onClose} title={`Ask ${a.name}`} description="Your request goes through the alumni relations office." footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={send.isPending} onClick={() => send.mutate()}>Send request</Button></>}>
      <Field label="Topic">{(id) => <Select id={id} value={topic} onChange={(e) => setTopic(e.target.value)}>{a.skills.map((s) => <option key={s}>{s}</option>)}</Select>}</Field>
      <Field label="Message (min. 20 characters)" hint="Say what you’d like help with and when you’re free." className="mt-3">{(id) => <textarea id={id} rows={4} className="w-full rounded-lg border border-border bg-card p-2 text-sm" value={message} onChange={(e) => setMessage(e.target.value)} />}</Field>
    </Dialog>
  )
}
