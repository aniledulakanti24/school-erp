import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { MessageSquareText, SlidersHorizontal } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { MiniChart } from '@/components/MiniChart'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, PageHeader, Skeleton, StatCard, useToast } from '@/components/ui'

type Answer = { title: string; unit: string; kind: 'bar' | 'line'; series: { label: string; value: number }[]; insight: string; understood: { metric: string; dimension: string; days: number } }
type WhatIf = { attendance: { threshold: number; barred: number; of: number; bySection: [string, number][]; nearMiss: number }; pass: { mark: number; current: number; failing: number; of: number; courses: number; bySection: [string, number][] } }
const EXAMPLES = ['attendance by section last month', 'attendance trend over the last 60 days', 'fees outstanding by programme', 'fees collected by month', 'average marks by gender', 'admissions by source', 'how many learners by level']

/** Ask in plain words, get a chart — and test policy changes before making them. */
export default function AnalyticsPage() {
  const toast = useToast()
  const [q, setQ] = useState(EXAMPLES[0])
  const [answer, setAnswer] = useState<Answer | null>(null)
  const askM = useMutation({ mutationFn: (text: string) => api.post<Answer>('/analytics/ask', { q: text }), onSuccess: setAnswer, onError: (e) => toast(errorMessage(e), 'error') })
  const [att, setAtt] = useState(75)
  const [pass, setPass] = useState<number | null>(null)
  const w = useQuery({ queryKey: ['whatif', att, pass], queryFn: () => api.get<WhatIf>(`/analytics/whatif?attendance=${att}${pass !== null ? `&pass=${pass}` : ''}`), placeholderData: (p) => p })
  const go = (text: string) => { setQ(text); askM.mutate(text) }
  return (
    <>
      <PageHeader title="Analytics" description="Plain-words questions over live data, and a what-if simulator for policy changes" />
      <Card className="mb-4">
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><MessageSquareText className="size-4" />Ask a question</CardTitle></CardHeader>
        <CardContent>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); go(q) }}><Input aria-label="Question" value={q} onChange={(e) => setQ(e.target.value)} /><Button loading={askM.isPending}>Show</Button></form>
          <div className="mt-2 flex flex-wrap gap-1.5">{EXAMPLES.map((x) => <button key={x} onClick={() => go(x)} className="cursor-pointer rounded-full border border-border px-2.5 py-0.5 text-xs hover:bg-muted">{x}</button>)}</div>
          {answer && (
            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{answer.title}</p><span className="flex gap-1 text-xs"><Badge variant="muted">{answer.understood.metric}</Badge><Badge variant="muted">by {answer.understood.dimension}</Badge><Badge variant="muted">{answer.understood.days} days</Badge></span></div>
              <MiniChart series={answer.series} kind={answer.kind} unit={answer.unit} />
              <p className="text-sm text-muted-foreground">{answer.insight}</p>
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><SlidersHorizontal className="size-4" />What if we changed the rules?</CardTitle></CardHeader>
        <CardContent>
          {!w.data ? <Skeleton className="h-40" /> : (
            <div className="grid gap-6 md:grid-cols-2">
              <div>
                <label className="block text-sm font-medium">Minimum attendance to sit exams: <span className="tabular-nums">{att}%</span><input type="range" min={50} max={95} step={5} value={att} onChange={(e) => setAtt(Number(e.target.value))} className="mt-1 w-full" /></label>
                <div className="mt-3 grid grid-cols-2 gap-2"><StatCard label="Would be barred" value={`${w.data.attendance.barred} / ${w.data.attendance.of}`} tone="danger" /><StatCard label="Within 5% of the line" value={w.data.attendance.nearMiss} tone="warning" /></div>
                <p className="mt-2 text-xs text-muted-foreground">Most affected: {w.data.attendance.bySection.map(([s, n]) => `${s} (${n})`).join(', ') || 'none'}</p>
              </div>
              <div>
                <label className="block text-sm font-medium">Pass mark: <span className="tabular-nums">{pass ?? w.data.pass.current}%</span> <span className="text-xs text-muted-foreground">(current {w.data.pass.current}%)</span><input type="range" min={25} max={60} step={1} value={pass ?? w.data.pass.current} onChange={(e) => setPass(Number(e.target.value))} className="mt-1 w-full" /></label>
                <div className="mt-3 grid grid-cols-2 gap-2"><StatCard label="Learners failing a course" value={`${w.data.pass.failing} / ${w.data.pass.of}`} tone="danger" /><StatCard label="Course failures" value={w.data.pass.courses} tone="warning" /></div>
                <p className="mt-2 text-xs text-muted-foreground">Most affected: {w.data.pass.bySection.map(([s, n]) => `${s} (${n})`).join(', ') || 'none'}</p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  )
}
