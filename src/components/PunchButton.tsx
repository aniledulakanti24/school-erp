import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, LogIn, LogOut } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useMe } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { StaffAttendance } from '@/lib/peopleTypes'
import { useToast } from '@/components/ui'

type Day = { lateAfter: string; workday?: boolean; self: { today: StaffAttendance | null } | null }

/** One-tap punch in / punch out in the top bar for anyone on staff; shares its cache with the attendance page. */
export function PunchButton() {
  const { user } = useMe()
  const staff = (user.role === 'FACULTY' || user.role === 'INST_ADMIN') && !!user.personId
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['staff-att', 'punch'], queryFn: () => api.get<Day>('/hr/attendance?self=1'), enabled: staff, staleTime: 60_000, retry: false })
  const punch = useMutation({
    mutationFn: () => api.post<{ action: 'in' | 'out'; at: string; late?: boolean }>('/hr/attendance/check'),
    onSuccess: (r) => { toast(r.action === 'in' ? `Punched in at ${r.at}${r.late ? ' — marked late' : ''}` : `Punched out at ${r.at}. Have a good evening!`); void qc.invalidateQueries({ queryKey: ['staff-att'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const self = q.data?.self
  if (!staff || !self) return null
  const t = self.today
  if (t?.out) return (
    <Link to="/hr/attendance" title={`In ${t.in} · out ${t.out}`} className="hidden h-8 items-center gap-1.5 rounded-full bg-success/10 px-3 text-xs font-medium text-success hover:bg-success/15 md:flex">
      <CheckCircle2 className="size-3.5" />{t.in}–{t.out}
    </Link>
  )
  const isIn = !!t?.in
  return (
    <button onClick={() => punch.mutate()} disabled={punch.isPending} aria-label={isIn ? 'Punch out' : 'Punch in'} title={isIn ? `In since ${t!.in} — tap to punch out` : `Arrivals after ${q.data!.lateAfter} are marked late`}
      className={cn('flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold transition disabled:opacity-60 sm:px-3',
        isIn ? 'bg-card text-foreground ring-1 ring-border hover:bg-muted' : 'bg-success text-white shadow-sm hover:bg-success/90')}>
      {isIn ? <><span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" /><span className="relative inline-flex size-2 rounded-full bg-success" /></span><span className="hidden sm:inline">In {t!.in} ·</span><LogOut className="size-3.5" /><span className="hidden sm:inline">Punch out</span></>
        : <><LogIn className="size-3.5" /><span>Punch in</span></>}
    </button>
  )
}
