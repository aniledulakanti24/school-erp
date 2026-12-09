import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Award, BadgeCheck, Eye, EyeOff, IdCard, ShieldCheck, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import type { CredentialRow, Dashboard } from '@/lib/apiTypes'
import { errorMessage } from '@/lib/queries'
import { useFormat, useMe } from '@/lib/session'
import { appHostPath, cn } from '@/lib/utils'
import { Badge, Button, Card, EmptyState, PageHeader, Skeleton, useToast } from '@/components/ui'
import { ChildSwitcher, LearnerFace, toSwitchKid } from '@/components/ChildSwitcher'
import { stagger } from '@/components/motion'
import { CredentialDialog } from './CredentialsPage'
import { EIdSection } from './idcards/EIdSection'
import { CreditStatementView } from '@/components/CreditStatement'
import { Oid4vciDialog } from '@/components/Oid4vciDialog'

export default function WalletPage() {
  const { user, tenant } = useMe()
  const f = useFormat()
  const qc = useQueryClient()
  const toast = useToast()
  const [openId, setOpenId] = useState<string | null>(null)
  const [exportId, setExportId] = useState<{ id: string; title: string } | null>(null)
  const { data, isLoading } = useQuery({ queryKey: ['credentials', 'wallet'], queryFn: () => api.get<CredentialRow[]>('/credentials') })
  const dash = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dashboard>('/dashboard') })
  const learners = dash.data?.kind === 'guardian' ? dash.data.children.map((c) => c.learner) : dash.data?.kind === 'student' ? [dash.data.learner] : []
  const [child, setChild] = useState<string | null>(null)
  const learner = learners.find((l) => l.id === child) ?? learners[0]
  const share = useMutation({
    mutationFn: ({ id, shared }: { id: string; shared: boolean }) => api.patch(`/credentials/${id}/share`, { shared }),
    onSuccess: (_, v) => { toast(v.shared ? 'Anyone with the link or QR code can verify it' : 'Hidden — the link and QR code stop working'); void qc.invalidateQueries({ queryKey: ['credentials'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const mine = (data ?? []).filter((c) => !learner || c.learnerId === learner.id)
  const creditBased = learner && ['UG', 'PG', 'PHD', 'DIPLOMA'].includes(learner.level)

  return (
    <>
      <PageHeader title="Credential wallet" description="Your verifiable certificates, badges and transcripts — you control who can see them" />
      <ChildSwitcher className="mb-4" kids={learners.map(toSwitchKid)} value={learner?.id ?? ''} onChange={setChild} />
      {learner && (
        <Card className="anim-rise mb-4 flex flex-wrap items-center gap-4 p-4 text-sm">
          <span className="relative"><LearnerFace name={`${learner.firstName} ${learner.lastName}`} photo={learner.photo} className="size-12" /><span className="absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-full bg-brand text-white ring-2 ring-card"><IdCard className="size-3" /></span></span>
          <div className="flex-1">
            <p className="text-[15px] font-semibold">{learner.firstName} {learner.lastName}</p>
            <p className="text-muted-foreground">Lifelong learner ID <span className="font-mono">{learner.id.toUpperCase()}</span></p>
          </div>
          {tenant?.country === 'IN' && (
            <div className="flex flex-wrap gap-2">
              <span className={cn('flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold', learner.apaarId ? 'bg-success/12 text-success' : 'bg-muted text-muted-foreground')}>{learner.apaarId && <ShieldCheck className="size-3.5" />}{learner.apaarId ? `APAAR ${learner.apaarId} · linked` : 'APAAR not linked'}</span>
              {learner.abcId && <Badge variant="success">ABC {learner.abcId}</Badge>}
            </div>
          )}
        </Card>
      )}

      {learner && <EIdSection learnerId={learner.id} />}

      {isLoading ? <Skeleton className="h-64" /> : !mine.length ? <Card><EmptyState icon={<Award />} title="No credentials yet" description="Certificates, badges and transcripts appear here when your institution issues them." /></Card> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {mine.map((c, i) => {
            const badge = c.template === 'ATTENDANCE_BADGE' || c.template === 'COURSE_COMPLETION'
            return (
              <Card key={c.id} className={cn('anim-rise lift group relative flex flex-col overflow-hidden p-4 pt-5', c.status === 'REVOKED' && 'opacity-70')} style={stagger(i + 2)}><span className={cn('absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r', badge ? 'from-amber-300 to-coral' : 'from-brand/60 to-[#7b6cf0]')} aria-hidden />
                <button className="flex cursor-pointer items-start gap-3 text-start" onClick={() => setOpenId(c.id)}>
                  <div className={cn('flex size-12 shrink-0 items-center justify-center rounded-2xl text-2xl transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110', badge ? 'bg-warning/15' : 'bg-brand-soft')}>
                    {badge ? '🏅' : /identity|id card/i.test(c.title) ? '🪪' : /report|transcript|mark/i.test(c.title) ? '📜' : '🎓'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{c.title}</p>
                    <p className="text-xs text-muted-foreground">Issued {f.date(c.issuedAt)} · {tenant?.name}</p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      <span className={cn('flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', c.status === 'ACTIVE' ? 'bg-success/12 text-success' : 'bg-danger/10 text-danger')}>{c.status === 'ACTIVE' ? <><BadgeCheck className="size-3" />Verified</> : 'Revoked'}</span>
                      {c.digilocker && <Badge variant="info">In DigiLocker</Badge>}
                    </div>
                  </div>
                </button>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/70 pt-3">
                  <span className={cn('flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium', c.shared ? 'bg-info/10 text-info' : 'bg-muted text-muted-foreground')}>{c.shared ? <><Eye className="size-3.5" />Shareable</> : <><EyeOff className="size-3.5" />Private</>}</span>
                  {user.role === 'STUDENT' || user.role === 'GUARDIAN' ? (
                    <span className="flex gap-1"><Button size="sm" variant="ghost" disabled={c.status === 'REVOKED'} onClick={() => setExportId({ id: c.id, title: c.title })} title="Add to another wallet (OpenID4VCI)"><Wallet className="size-4" /></Button><Button size="sm" variant="ghost" disabled={c.status === 'REVOKED'} onClick={() => share.mutate({ id: c.id, shared: !c.shared })}>{c.shared ? 'Make private' : 'Allow sharing'}</Button></span>
                  ) : null}
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {creditBased && <div className="mt-6"><CreditStatementView learnerId={learner.id} /></div>}

      <p className="anim-rise mt-6 flex items-center gap-2 rounded-2xl bg-brand-soft/50 px-4 py-3 text-xs text-muted-foreground" style={stagger(4)}><ShieldCheck className="size-4 shrink-0 text-brand" />Employers and universities can check any credential at <span className="font-mono">{appHostPath('/verify')}</span> — no account needed. Only you decide which credentials are shareable.</p>
      {openId && <CredentialDialog id={openId} onClose={() => setOpenId(null)} />}
      {exportId && <Oid4vciDialog credentialId={exportId.id} title={exportId.title} onClose={() => setExportId(null)} />}
    </>
  )
}
