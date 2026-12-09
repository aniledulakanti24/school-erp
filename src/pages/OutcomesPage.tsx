import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookCheck } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import { KidPicker, useKids } from '@/components/KidPicker'
import { CountUp, Ring, stagger } from '@/components/motion'
import { subjectEmoji } from '@/components/ReportCardView'
import { Badge, Card, EmptyState, Field, PageHeader, Select, Skeleton, Table, Tabs, Td, Th, useToast } from '@/components/ui'

type Lo = { code: string; subject: string; grade: number; text: string }
type ClassView = { sections: { id: string; name: string }[]; sectionId: string; grade: number; subject: string; subjects: string[]; outcomes: (Lo & { taught: boolean; assessed: number; secure: number })[]; rows: { learnerId: string; name: string; levels: Record<string, 1 | 2 | 3 | null> }[] }
const LV = { 1: { label: 'Beginning', short: 'B', cls: 'bg-danger/15 text-danger' }, 2: { label: 'Developing', short: 'D', cls: 'bg-warning/20 text-warning' }, 3: { label: 'Secure', short: 'S', cls: 'bg-success/15 text-success' } } as const

/** Competency-based tracking against grade-wise learning outcomes (guided by NCERT): taught in lesson plans, assessed per child. */
export default function OutcomesPage() {
  const { user } = useMe()
  return user.role === 'GUARDIAN' || user.role === 'STUDENT' ? <Family /> : <Staff />
}

function Staff() {
  const qc = useQueryClient()
  const toast = useToast()
  const [sel, setSel] = useState<{ sectionId?: string; subject: string }>({ subject: 'Mathematics' })
  const q = useQuery({ queryKey: ['outcomes', sel], queryFn: () => api.get<ClassView>(`/outcomes?subject=${encodeURIComponent(sel.subject)}${sel.sectionId ? `&sectionId=${sel.sectionId}` : ''}`) })
  const set = useMutation({ mutationFn: (b: { learnerId: string; code: string; level: 1 | 2 | 3 | null }) => api.put('/outcomes', b), onSuccess: () => qc.invalidateQueries({ queryKey: ['outcomes'] }), onError: (e) => toast(errorMessage(e), 'error') })
  if (!q.data) return <Skeleton className="h-96" />
  const v = q.data
  const cycle = (cur: 1 | 2 | 3 | null) => (cur === null ? 1 : cur === 3 ? null : ((cur + 1) as 2 | 3))
  return (
    <>
      <PageHeader title="Learning outcomes" crumbs={[{ label: 'Teaching' }, { label: 'Learning outcomes' }]} description="Grade-wise outcomes for Maths, English and EVS. Tag them in lesson plans; tap a cell to record each child’s level." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Class">{(id) => <Select id={id} value={v.sectionId} onChange={(e) => setSel({ ...sel, sectionId: e.target.value })}>{v.sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>
        <Tabs value={v.subject} onChange={(subject) => setSel({ ...sel, subject })} items={v.subjects.map((s) => ({ value: s, label: s }))} />
      </div>
      {!v.outcomes.length ? <EmptyState icon={<BookCheck />} title="No outcomes for this grade" /> : <>
        <div className="mb-4 grid gap-3 md:grid-cols-2">{v.outcomes.map((o) => (
          <Card key={o.code} className="p-3 text-sm">
            <div className="flex items-start gap-2"><span className="font-mono text-xs text-muted-foreground">{o.code}</span><p className="flex-1">{o.text}</p>{o.taught ? <Badge variant="success">taught</Badge> : <Badge variant="outline">not in a plan yet</Badge>}</div>
            <p className="mt-1 text-xs text-muted-foreground">{o.secure}/{v.rows.length} secure · {o.assessed} assessed</p>
          </Card>))}
        </div>
        <Card className="overflow-x-auto">
          <Table><thead><tr><Th>Child</Th>{v.outcomes.map((o) => <Th key={o.code} className="text-center font-mono text-[11px]" title={o.text}>{o.code}</Th>)}</tr></thead>
            <tbody>{v.rows.map((r) => <tr key={r.learnerId}><Td className="whitespace-nowrap">{r.name}</Td>{v.outcomes.map((o) => { const cur = r.levels[o.code]; return (
              <Td key={o.code} className="text-center"><button onClick={() => set.mutate({ learnerId: r.learnerId, code: o.code, level: cycle(cur) })} aria-label={`${r.name} ${o.code}: ${cur ? LV[cur].label : 'not assessed'}`} className={cn('size-8 rounded-md border text-xs font-semibold', cur ? LV[cur].cls : 'text-muted-foreground hover:bg-muted')}>{cur ? LV[cur].short : '·'}</button></Td>) })}</tr>)}</tbody></Table>
        </Card>
        <p className="mt-2 text-xs text-muted-foreground">Tap to cycle: · → B (beginning) → D (developing) → S (secure) → clear. Outcomes are written for UnifiedTree from NCERT’s grade-wise learning outcomes; codes are not official.</p>
      </>}
    </>
  )
}

const LV_BAR = { 1: 'bg-danger', 2: 'bg-warning', 3: 'bg-success' } as const

function Family() {
  const { kids } = useKids()
  const [kid, setKid] = useState('')
  const id = kid || kids[0]?.id
  const q = useQuery({ queryKey: ['outcomes', 'child', id], queryFn: () => api.get<{ learner: { name: string; grade: number }; outcomes: (Lo & { level: 1 | 2 | 3 | null })[] }>(`/outcomes?learnerId=${id}`), enabled: !!id })
  const all = q.data?.outcomes ?? []
  const count = (l: 1 | 2 | 3 | null) => all.filter((o) => o.level === l).length
  return (
    <>
      <PageHeader title="Learning outcomes" crumbs={[{ label: 'My children' }, { label: 'Learning outcomes' }]} description="What your child can do in Maths, English and EVS this year" />
      <KidPicker kids={kids} value={id ?? ''} onChange={setKid} />
      {!q.data ? <Skeleton className="h-64" /> : !all.length ? <Card><EmptyState icon={<BookCheck />} title="Outcomes are tracked in Grades 1–5" /></Card> : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
            {([[3, 'Secure', '🌟', 'bg-success/10'], [2, 'Developing', '🌱', 'bg-warning/10'], [1, 'Beginning', '🐣', 'bg-coral-soft'], [null, 'Not yet assessed', '⏳', 'bg-muted/60']] as const).map(([l, label, emoji, cls], i) => (
              <div key={label} className={cn('anim-rise flex items-center gap-3 rounded-2xl p-3', cls)} style={stagger(i)}>
                <span className="grid size-11 place-items-center rounded-2xl bg-white text-xl shadow-sm">{emoji}</span>
                <div><p className="text-xl font-semibold tabular-nums"><CountUp value={count(l)} /></p><p className="text-xs text-muted-foreground">{label}</p></div>
              </div>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-3">{['Mathematics', 'English', 'EVS'].map((s, si) => {
            const list = all.filter((o) => o.subject === s)
            const secure = list.length ? Math.round((list.filter((o) => o.level === 3).length / list.length) * 100) : 0
            return (
              <Card key={s} className="anim-rise lift group p-5" style={stagger(si + 2)}>
                <div className="mb-4 flex items-center gap-3">
                  <span className="hover-wiggle grid size-11 place-items-center rounded-2xl bg-brand-soft text-2xl">{subjectEmoji(s)}</span>
                  <div className="flex-1"><p className="font-semibold">{s}</p><p className="text-xs text-muted-foreground">{list.length} outcomes this year</p></div>
                  <Ring pct={secure} color="var(--success)"><CountUp value={secure} /></Ring>
                </div>
                <ul className="space-y-2.5">{list.map((o, i) => (
                  <li key={o.code} className="anim-rise rounded-2xl bg-muted/40 p-3" style={stagger(si + i + 3)}>
                    <p className="text-[13px]">{o.text}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="flex gap-1">{[1, 2, 3].map((n) => <span key={n} className="h-1.5 w-7 overflow-hidden rounded-full bg-muted">{o.level && n <= o.level && <span className={cn('anim-fill block h-full rounded-full', LV_BAR[o.level])} style={{ width: '100%', ...stagger(i + n) }} />}</span>)}</div>
                      <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', o.level ? LV[o.level].cls : 'bg-muted text-muted-foreground')}>{o.level ? LV[o.level].label : 'Not yet assessed'}</span>
                    </div>
                  </li>))}</ul>
              </Card>
            )
          })}</div>
          <p className="mt-3 text-xs text-muted-foreground">Beginning → Developing → Secure. Teachers update these as they check each skill in class.</p>
        </>
      )}
    </>
  )
}
