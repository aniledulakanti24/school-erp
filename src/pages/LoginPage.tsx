import { SchoolMark } from '@/components/SchoolMark'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, BadgeCheck, RotateCcw, ShieldCheck } from 'lucide-react'
import { api } from '@/lib/api'
import { clearOfflineData } from '@/lib/offline'
import { useSession } from '@/lib/session'
import { FRAMEWORKS } from '@/lib/frameworks'
import type { Role, Tenant, User } from '@/types'
import { Avatar, Button, Input, Skeleton, useToast } from '@/components/ui'
import { LanguagePicker } from '@/components/LanguagePicker'
import { ThemeToggle } from '@/components/AppShell'

const TYPE_LABEL: Record<Tenant['type'], string> = { SCHOOL: 'K-12 school', COLLEGE: 'Engineering college', UNIVERSITY: 'Research university', TRAINING: 'Training institute' }
const ROLE_HINT: Record<Role, string> = {
  SUPER_ADMIN: 'All institutions, framework packs, languages and card orders.',
  INST_ADMIN: 'Institution overview, approvals, admissions, fees, HR and accreditation.',
  FACULTY: 'My day, timetable, attendance, gradebook and my learners.',
  STUDENT: 'My day, learning, results, wallet, fees and placements.',
  GUARDIAN: 'Children’s progress, fees, bus tracking and messages.',
}

/** Split-screen demo sign-in: brand panel on one side, institution → role cards (or a demo email) on the other. */
export default function LoginPage() {
  const { t } = useTranslation()
  const { signIn } = useSession()
  const navigate = useNavigate()
  const toast = useToast()
  const qc = useQueryClient()
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const { data, isLoading } = useQuery({ queryKey: ['demo-users'], queryFn: () => api.get<{ tenants: Tenant[]; users: User[] }>('/demo-users') })

  const tenants = data?.tenants.filter((tn) => tn.id !== 'platform' && data.users.some((u) => u.tenantId === tn.id)) ?? []
  const superUser = data?.users.find((u) => u.role === 'SUPER_ADMIN')
  const selected = data?.tenants.find((x) => x.id === tenantId)
  const tenantUsers = data?.users.filter((u) => u.tenantId === tenantId) ?? []

  async function enter(u: User) {
    setBusy(u.id)
    try {
      await signIn(u.id)
      navigate('/')
    } finally {
      setBusy(null)
    }
  }
  function byEmail(e: React.FormEvent) {
    e.preventDefault()
    const u = data?.users.find((x) => x.email.toLowerCase() === email.trim().toLowerCase())
    if (u) void enter(u)
    else toast('No demo account with that email or admission number', 'error')
  }

  const row = 'flex w-full cursor-pointer items-center gap-3 rounded-xl border border-border bg-card p-3 text-start transition hover:border-brand/50 hover:shadow-sm disabled:opacity-60'

  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-zinc-950 bg-[radial-gradient(120%_80%_at_0%_100%,color-mix(in_oklab,var(--brand)_35%,transparent),transparent_60%)] p-10 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-lg bg-brand font-bold">UT</span>
          <span className="text-lg font-semibold">{t('app.name')} Education ERP</span>
        </div>
        <svg aria-hidden viewBox="0 0 400 400" className="pointer-events-none absolute -bottom-10 start-1/2 w-[130%] -translate-x-1/2 text-white/10 rtl:translate-x-1/2" fill="none" stroke="currentColor" strokeWidth="3">
          <path d="M200 400V120M200 300l-90-90M200 300l90-90M200 220l-60-60M200 220l60-60M110 210H30M290 210h80M200 120l-40-50M200 120l40-50" />
        </svg>
        <div className="relative max-w-md">
          <h1 className="text-4xl font-bold leading-tight tracking-tight">{t('app.tagline')}.</h1>
          <p className="mt-4 text-white/70">Admissions, academics, fees, HR, research and credentials share one record, so nothing is lost from the first day of school to the PhD viva.</p>
        </div>
        <p className="relative text-sm text-white/60">Demo workspace with sample data</p>
      </aside>

      <main className="flex flex-col px-4 py-6 sm:px-10">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-semibold lg:invisible"><span className="flex size-8 items-center justify-center rounded-lg bg-brand text-sm font-bold text-white">UT</span>{t('app.name')}</span>
          <div className="flex items-center gap-1"><LanguagePicker /><ThemeToggle /></div>
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-8">
          {!selected ? (
            <>
              <h2 className="text-2xl font-bold">{t('login.title', 'Log in')}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t('login.chooseInstitution')} — each one shows how the ERP changes for every person.</p>
              <div className="mt-5 space-y-2">
                {isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}
                {tenants.map((tn) => (
                  <button key={tn.id} onClick={() => setTenantId(tn.id)} className={row}>
                    <SchoolMark tenant={tn} className="size-10 text-xs" />
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{tn.name}</span><span className="block truncate text-xs text-muted-foreground">{tn.city} · {TYPE_LABEL[tn.type]} · {FRAMEWORKS[tn.framework].name}</span></span>
                    <ArrowRight className="size-4 text-muted-foreground rtl:rotate-180" />
                  </button>
                ))}
                {superUser && (
                  <button onClick={() => enter(superUser)} disabled={!!busy} className={row}>
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted"><ShieldCheck className="size-5" /></span>
                    <span className="min-w-0 flex-1"><span className="block font-semibold">{t('login.platform')} <span className="font-normal text-muted-foreground">· {superUser.name}</span></span><span className="block text-xs text-muted-foreground">{ROLE_HINT.SUPER_ADMIN}</span></span>
                    <ArrowRight className="size-4 text-muted-foreground rtl:rotate-180" />
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <button onClick={() => setTenantId(null)} className="mb-4 flex w-fit cursor-pointer items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4 rtl:rotate-180" />{t('common.back')}</button>
              <h2 className="text-2xl font-bold">{selected.name}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t('login.chooseRole')} to explore how the ERP changes for each person.</p>
              <div className="mt-5 space-y-2">
                {tenantUsers.map((u) => (
                  <button key={u.id} onClick={() => enter(u)} disabled={!!busy} className={row}>
                    <Avatar name={u.name} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate"><span className="font-semibold">{t(`roles.${u.role}`)}</span><span className="text-sm text-muted-foreground"> · {u.name}</span></span>
                      <span className="block text-xs text-muted-foreground">{u.title}. {ROLE_HINT[u.role]}</span>
                    </span>
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                  </button>
                ))}
              </div>
            </>
          )}

          <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or use a demo email<span className="h-px flex-1 bg-border" /></div>
          <form onSubmit={byEmail} className="space-y-3">
            <label className="block text-sm font-medium" htmlFor="demo-email">Email or admission number</label>
            <Input id="demo-email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@unifiedtree.app" autoComplete="off" />
            <Button type="submit" className="w-full" loading={!!busy}>Continue</Button>
          </form>
          <p className="mt-4 rounded-lg bg-info/10 p-3 text-sm text-info">Demo sign-in has no password check. Connect real authentication (SSO, OTP or passkeys) before storing live learner data.</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Link to="/verify"><Button variant="ghost" size="sm"><BadgeCheck /> Verify a certificate</Button></Link>
          <Button variant="ghost" size="sm" onClick={async () => { clearOfflineData(); await api.post('/reset'); await qc.invalidateQueries(); toast(t('login.resetDone')) }}><RotateCcw /> {t('login.reset')}</Button>
        </div>
      </main>
    </div>
  )
}
