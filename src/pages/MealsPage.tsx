import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Download, Utensils } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { downloadFile, todayIso } from '@/lib/utils'
import type { MealDay } from '@/types'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, EmptyState, Field, Input, PageHeader, Skeleton, StatCard, Table, Td, Th, useToast } from '@/components/ui'

type Alert = { learnerId: string; name: string; section: string; allergies: string[] }
type View = {
  days: MealDay[]; today: (MealDay & { presentToday: number | null; sheetsMarked: number; sectionsTotal: number; alerts: Alert[] }) | null
  alertsByDay?: { date: string; alerts: Alert[] }[]; stats?: { days: number; meals: number; avgPct: number | null; grainKg: number; unrecorded: number }
}

/** School meals (PM POSHAN for government & aided schools): menu, allergy alerts, daily count and the monthly return. */
export default function MealsPage() {
  const { user } = useMe()
  const f = useFormat()
  const q = useQuery({ queryKey: ['meals'], queryFn: () => api.get<View>('/meals') })
  const [edit, setEdit] = useState<MealDay | null>(null)
  if (!q.data) return <Skeleton className="h-96" />
  const v = q.data
  const family = user.role === 'GUARDIAN' || user.role === 'STUDENT'
  if (family) return (
    <>
      <PageHeader title="School meals" crumbs={[{ label: 'My children' }, { label: 'Meals' }]} description="This week’s menu, with a warning if a dish contains something your child is allergic to" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{v.days.map((d) => { const al = v.alertsByDay?.find((x) => x.date === d.date)?.alerts ?? []; return (
        <Card key={d.date} className="p-4"><p className="font-semibold">{f.date(d.date, { weekday: 'long', day: 'numeric', month: 'short' })}</p>
          <ul className="mt-1 text-sm">{d.menu.map((m) => <li key={m}>• {m}</li>)}</ul>
          {d.allergens.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Contains: {d.allergens.join(', ')}</p>}
          {al.map((a) => <p key={a.learnerId} className="mt-2 flex items-center gap-1 rounded bg-danger/10 p-1.5 text-xs text-danger"><AlertTriangle className="size-3.5" />{a.name.split(' ')[0]} is allergic to {a.allergies.join(', ')} — the kitchen gives an alternative</p>)}
        </Card>) })}
        {!v.days.length && <EmptyState title="No menu published yet" />}
      </div>
    </>
  )
  const exportReturn = () => {
    const rows = v.days.filter((d) => d.date < todayIso())
    downloadFile(`meal-return-${todayIso().slice(0, 7)}.csv`, ['Date,Enrolled,Meals served,% served,Food grain (kg),Menu', ...rows.map((d) => `${d.date},${d.enrolled},${d.served ?? ''},${d.served !== null ? Math.round((d.served / d.enrolled) * 100) : ''},${d.foodGrainKg ?? ''},"${d.menu.join('; ')}"`)].join('\n'), 'text/csv')
  }
  return (
    <>
      <PageHeader title="School meals" crumbs={[{ label: 'Operations' }, { label: 'Meals' }]} description="Menu, allergy alerts and the daily count — exported for the PM POSHAN monthly return"
        actions={<Button variant="outline" onClick={exportReturn}><Download />Monthly return (CSV)</Button>} />
      {v.stats && <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Meal days (30 days)" value={v.stats.days} />
        <StatCard label="Meals served" value={v.stats.meals.toLocaleString()} tone="success" />
        <StatCard label="Average uptake" value={v.stats.avgPct === null ? '—' : `${v.stats.avgPct}%`} tone="info" />
        <StatCard label="Days not recorded" value={v.stats.unrecorded} tone={v.stats.unrecorded ? 'danger' : 'success'} />
      </div>}
      <div className="grid gap-4 xl:grid-cols-[1fr_24rem]">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Utensils className="size-4" />Days</CardTitle></CardHeader>
          <CardContent className="overflow-x-auto">
            <Table><thead><tr><Th>Date</Th><Th>Menu</Th><Th className="text-right">Served</Th><Th /></tr></thead>
              <tbody>{[...v.days].reverse().map((d) => <tr key={d.date}><Td className="whitespace-nowrap">{f.date(d.date, { weekday: 'short', day: 'numeric', month: 'short' })}</Td><Td><span className="line-clamp-1 text-sm">{d.menu.join(', ')}</span>{d.allergens.length > 0 && <span className="text-xs text-muted-foreground">contains {d.allergens.join(', ')}</span>}</Td>
                <Td className="text-right tabular-nums">{d.served === null ? (d.date <= todayIso() ? <Badge variant="warning">not recorded</Badge> : '—') : `${d.served}/${d.enrolled}`}</Td>
                <Td><Button size="sm" variant="ghost" onClick={() => setEdit(d)}>{d.date > todayIso() ? 'Menu' : 'Record'}</Button></Td></tr>)}</tbody></Table>
          </CardContent>
        </Card>
        {v.today && <Card className="h-fit">
          <CardHeader><CardTitle>Today</CardTitle><p className="text-xs text-muted-foreground">{v.today.menu.join(', ')}</p></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>Expected: <b>{v.today.presentToday ?? '—'}</b> present ({v.today.sheetsMarked}/{v.today.sectionsTotal} classes marked) of {v.today.enrolled} enrolled</p>
            {v.today.alerts.length ? <div><p className="mb-1 flex items-center gap-1 font-medium text-danger"><AlertTriangle className="size-4" />Allergy alerts ({v.today.alerts.length})</p><ul className="space-y-1">{v.today.alerts.map((a) => <li key={a.learnerId} className="rounded bg-danger/10 px-2 py-1">{a.name} · {a.section} — {a.allergies.join(', ')}</li>)}</ul></div> : <p className="text-success">No allergy clashes with today’s menu.</p>}
            <Button className="w-full" onClick={() => setEdit(v.today)}>Record meals served</Button>
          </CardContent>
        </Card>}
      </div>
      {edit && <EditDialog d={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

function EditDialog({ d, onClose }: { d: MealDay; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const future = d.date > todayIso()
  const [b, setB] = useState({ served: String(d.served ?? ''), grain: String(d.foodGrainKg ?? ''), menu: d.menu.join(', '), allergens: d.allergens.join(', ') })
  const save = useMutation({ mutationFn: () => api.put(`/meals/${d.date}`, future ? { menu: b.menu.split(','), allergens: b.allergens.split(',') } : { served: Number(b.served), foodGrainKg: b.grain ? Number(b.grain) : undefined }), onSuccess: () => { toast('Saved'); void qc.invalidateQueries({ queryKey: ['meals'] }); onClose() }, onError: (e) => toast(errorMessage(e), 'error') })
  return (
    <Dialog open onClose={onClose} title={future ? 'Menu' : 'Meals served'} description={d.date} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Save</Button></>}>
      {future ? <>
        <Field label="Dishes (comma-separated)">{(id) => <Input id={id} value={b.menu} onChange={(e) => setB({ ...b, menu: e.target.value })} />}</Field>
        <Field className="mt-3" label="Allergens (comma-separated)" hint="e.g. Milk, Peanut, Gluten, Egg — used for allergy alerts">{(id) => <Input id={id} value={b.allergens} onChange={(e) => setB({ ...b, allergens: e.target.value })} />}</Field>
      </> : <div className="grid gap-3 sm:grid-cols-2">
        <Field label={`Children served (of ${d.enrolled})`}>{(id) => <Input id={id} type="number" min={0} max={d.enrolled} value={b.served} onChange={(e) => setB({ ...b, served: e.target.value })} />}</Field>
        <Field label="Food grain used (kg)">{(id) => <Input id={id} type="number" min={0} step={0.1} value={b.grain} onChange={(e) => setB({ ...b, grain: e.target.value })} />}</Field>
      </div>}
    </Dialog>
  )
}
