import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, CheckCircle2, Search } from 'lucide-react'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/session'
import { cn } from '@/lib/utils'
import { Badge, Card, EmptyState, Input, PageHeader, Skeleton } from '@/components/ui'

export type ApprovalItem = { id: string; module: string; title: string; detail: string; at: string; to: string }
export type Approvals = { items: ApprovalItem[]; counts: Record<string, number> }

/** One inbox for every decision waiting on the institution: leave, admissions, placements, mentoring, research, card orders. */
export default function ApprovalsPage() {
  const f = useFormat()
  const q = useQuery({ queryKey: ['approvals'], queryFn: () => api.get<Approvals>('/approvals') })
  const [module, setModule] = useState('')
  const [text, setText] = useState('')
  const items = (q.data?.items ?? []).filter((x) => (!module || x.module === module) && (!text || `${x.title} ${x.detail}`.toLowerCase().includes(text.toLowerCase())))
  const total = q.data?.items.length ?? 0
  return (
    <>
      <PageHeader title="Approvals" description={q.data ? `${total} waiting · across ${Object.keys(q.data.counts).length} modules` : 'Everything waiting for a decision'} />
      {!q.data ? <Skeleton className="h-96" /> : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label="Search approvals" className="ps-9" placeholder="Search approvals" value={text} onChange={(e) => setText(e.target.value)} />
            </div>
          </div>
          <div className="mb-4 flex flex-wrap gap-1 rounded-lg bg-muted p-1 text-sm sm:inline-flex">
            {[['', total] as const, ...Object.entries(q.data.counts)].map(([m, n]) => (
              <button key={m || 'all'} onClick={() => setModule(m)} className={cn('cursor-pointer rounded-md px-3 py-1.5', module === m ? 'bg-card font-medium shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                {m || 'All'} <span className="ms-1 text-xs text-muted-foreground">{n}</span>
              </button>
            ))}
          </div>
          {!items.length ? <Card><EmptyState icon={<CheckCircle2 />} title="All caught up" description="Nothing is waiting for a decision." /></Card> : (
            <Card className="divide-y divide-border">
              {items.map((x) => (
                <Link key={`${x.module}-${x.id}`} to={x.to} className="flex items-center gap-3 p-4 transition hover:bg-muted">
                  <Badge variant="outline" className="w-24 shrink-0 justify-center">{x.module}</Badge>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{x.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{x.detail}</p>
                  </div>
                  {x.at && <span className="hidden text-xs text-muted-foreground sm:block">{f.date(x.at)}</span>}
                  <ArrowRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                </Link>
              ))}
            </Card>
          )}
        </>
      )}
    </>
  )
}
