import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, XCircle } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { cn } from '@/lib/utils'
import type { PracticeSet } from '@/types'
import { Button, Dialog, Skeleton, useToast } from '@/components/ui'

/** Creates (or reopens) a 5-question practice set for one weak topic, lets the child answer, then shows the score and explanations. */
export function PracticeDialog({ learnerId, courseId, topicId, topic, onClose }: { learnerId: string; courseId: string; topicId: string; topic: string; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const start = useQuery({ queryKey: ['practice-start', learnerId, topicId], queryFn: () => api.post<{ id: string }>('/practice', { learnerId, courseId, topicId }), retry: false, staleTime: Infinity })
  const list = useQuery({ queryKey: ['practice', learnerId], queryFn: () => api.get<(PracticeSet & { course: string })[]>(`/practice?learnerId=${learnerId}`), enabled: !!start.data })
  const set = list.data?.find((p) => p.id === start.data?.id)
  const [answers, setAnswers] = useState<number[]>([])
  const [result, setResult] = useState<PracticeSet | null>(null)
  const submit = useMutation({
    mutationFn: () => api.post<PracticeSet>(`/practice/${set!.id}/submit`, { answers }),
    onSuccess: (r) => { setResult(r); void qc.invalidateQueries({ queryKey: ['practice'] }); void qc.invalidateQueries({ queryKey: ['mastery'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const shown = result ?? set
  const done = !!result
  return (
    <Dialog open onClose={onClose} title={`Practice: ${topic}`} description={shown?.mixed ? `General ${'revision'} for this subject — topic-specific questions for ${topic} will appear as teachers add them to the question bank.${done ? ` Score ${result!.score} of ${result!.questions.length}.` : ''}` : done ? `Score ${result!.score} of ${result!.questions.length} · this result now counts towards the topic` : 'Five questions. Take your time — there is no timer.'}
      footer={done ? <Button onClick={onClose}>Done</Button> : <><Button variant="outline" onClick={onClose}>Later</Button><Button disabled={!set || answers.filter((x) => x !== undefined).length < (set?.questions.length ?? 5)} loading={submit.isPending} onClick={() => submit.mutate()}>Check answers</Button></>}>
      {start.error ? <p className="text-sm text-danger">{errorMessage(start.error)}</p> : !shown ? <Skeleton className="h-64" /> : (
        <ol className="space-y-4">{shown.questions.map((q, i) => (
          <li key={i}>
            <p className="mb-2 text-sm font-medium">{i + 1}. {q.text}</p>
            <div className="grid gap-1.5 sm:grid-cols-2">{q.options.map((o, k) => {
              const picked = (done ? result!.answers![i] : answers[i]) === k
              const right = done && q.answer === k
              return (
                <button key={k} type="button" disabled={done} onClick={() => setAnswers((a) => { const n = [...a]; n[i] = k; return n })}
                  className={cn('flex items-center gap-2 rounded-lg border px-3 py-2 text-start text-[13px]', right ? 'border-success bg-success/10' : done && picked ? 'border-danger bg-danger/10' : picked ? 'border-brand bg-brand-soft' : 'border-border-strong hover:bg-muted')}>
                  {right ? <CheckCircle2 className="size-4 text-success" /> : done && picked ? <XCircle className="size-4 text-danger" /> : <span className="size-4 rounded-full border border-border-strong" />}{o}
                </button>)
            })}</div>
            {done && <p className="mt-1.5 text-xs text-muted-foreground">{q.explain}</p>}
          </li>))}</ol>
      )}
    </Dialog>
  )
}
