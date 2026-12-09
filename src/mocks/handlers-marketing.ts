// Marketing campaigns, the parent referral programme and workflow automation.
// Messages are simulated in this demo: runs and launches are logged, nothing leaves the browser.
import { http } from 'msw'
import { persist } from './db'
import { ApiError, audit, auth, byTenant, handle, requireRole } from './handlers'
import { counsellors, hrProfile, staffAtt } from './handlers-people'
import type { Db } from './seed'
import type { Invoice, Tenant, User } from '@/types'
import { levelOf, MODULES, type Perms } from '@/lib/permissions'
import {
  ACTIONS, CHANNELS, TRIGGER_MODULE, TRIGGERS, type AutoAction, type AutomationRule, type AutomationRun, type Audience, type Campaign, type CampaignStatus, type Channel, type Trigger,
} from '@/lib/growthTypes'

type GDb = Db & { campaigns?: Campaign[]; autoRules?: AutomationRule[]; autoRuns?: AutomationRun[]; referral?: Record<string, { reward: number; active: boolean }>; seeded?: string[] }

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const today = () => iso(new Date())
const addDays = (s: string, n: number) => { const d = new Date(`${s}T12:00:00`); d.setDate(d.getDate() + n); return iso(d) }
const rnd = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return ((h >>> 0) % 10000) / 10000 }
const uid = (p: string) => `${p}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`
const once = (db: GDb, key: string) => { db.seeded ??= []; if (db.seeded.includes(key)) return false; db.seeded.push(key); return true }
const learnerName = (db: Db, id: string) => { const l = db.learners.find((x) => x.id === id); return l ? `${l.firstName} ${l.lastName}` : 'Student' }

// ---------------- campaigns ----------------
function audienceSize(db: Db, t: Tenant, a: Audience) {
  if (a === 'ENQUIRIES') return db.applications.filter((x) => x.tenantId === t.id && !['ENROLLED', 'REJECTED'].includes(x.stage)).length
  if (a === 'PARENTS') return new Set(byTenant(db.learners, t.id).flatMap((l) => l.guardians.map((g) => g.phone || g.email))).size
  if (a === 'ALUMNI') return byTenant(db.alumni, t.id).length
  return null
}
function campaigns(db: GDb, t: Tenant) {
  db.campaigns ??= []
  if (once(db, `camp2:${t.id}`)) {
    db.campaigns = db.campaigns.filter((c) => !c.id.startsWith(`${t.id}-cmp-`))
    const y = new Date().getFullYear() + (new Date().getMonth() >= 9 ? 1 : 0)
    const seed: [string, string, Channel, Audience, CampaignStatus, number, number, number, string, string | undefined, number, number, number, number][] = [
      [`Admissions open ${y}–${String(y + 1).slice(2)}`, 'Get last year’s enquiries to apply', 'WHATSAPP', 'ENQUIRIES', 'COMPLETED', -40, -20, 2000, 'Dear {parent}, admissions for {year} are now open at {school}! Book a campus visit: {link}', undefined, 0.97, 0.62, 0.18, 0.03],
      ['Open day — Saturday campus tour', 'Bring families to see the campus', 'EVENT', 'PUBLIC', 'RUNNING', -10, 5, 45000, 'Join us for Open Day this Saturday, 10am–1pm. Meet teachers, see labs and sports facilities.', undefined, 1, 0.3, 0.09, 0.012],
      ['Instagram reels — “A day at school”', 'Grow reach among young parents nearby', 'SOCIAL', 'PUBLIC', 'RUNNING', -18, 12, 30000, 'See what a day at {school} looks like 🎒 Apply now — link in bio.', undefined, 1, 0.045, 0.004, 0.0004],
      ['Newspaper insert — city edition', 'Brand awareness before admissions season', 'PRINT', 'PUBLIC', 'COMPLETED', -55, -50, 60000, 'Admissions open · CBSE · Smart classrooms · Transport across the city', undefined, 1, 0.01, 0.0008, 0.0001],
      ['Refer-a-friend: fee rewards', 'Turn happy parents into ambassadors', 'REFERRAL', 'PARENTS', 'RUNNING', -25, 35, 0, 'Dear {parent}, know a family looking for a great school? Refer them and get a fee credit when they join!', undefined, 0.98, 0.4, 0.05, 0.012],
      ['Alumni newsletter — winter edition', 'Reconnect alumni and invite mentors', 'EMAIL', 'ALUMNI', 'DRAFT', 7, 7, 0, 'Hello {name}, here’s what’s new at {school} this term — and how you can mentor current students.', 'News from your old school', 0, 0, 0, 0],
    ]
    seed.forEach(([name, goal, channel, audience, status, s, e, budget, message, subject, dRate, eRate, lRate, aRate], i) => {
      const size = audienceSize(db, t, audience) ?? (channel === 'SOCIAL' ? 38000 : channel === 'PRINT' ? 120000 : 900)
      const live = status !== 'DRAFT'
      const reached = live ? Math.round(size * (status === 'RUNNING' ? 0.7 : 1)) : 0
      db.campaigns!.push({
        id: `${t.id}-cmp-${i}`, tenantId: t.id, name, goal, channel, audience, status, startOn: addDays(today(), s), endOn: addDays(today(), e), budget, spent: Math.round(budget * (status === 'COMPLETED' ? 0.96 : status === 'RUNNING' ? 0.55 : 0)),
        subject, message, code: `UT${(rnd(name) * 1e5).toFixed(0).padStart(5, '0')}`, createdAt: `${addDays(today(), s - 3)}T10:00:00Z`, createdBy: 'Admissions office',
        stats: { reached, delivered: Math.round(reached * dRate), engaged: Math.round(reached * eRate), leads: Math.max(live ? 1 : 0, Math.round(reached * lRate)), admissions: Math.round(reached * aRate) },
      })
    })
    persist()
  }
  return db.campaigns.filter((c) => c.tenantId === t.id)
}
const view = (c: Campaign) => ({ ...c, costPerLead: c.stats.leads ? Math.round(c.spent / c.stats.leads) : null, costPerAdmission: c.stats.admissions ? Math.round(c.spent / c.stats.admissions) : null })

// ---------------- automation engine ----------------
const balance = (i: Invoice) => i.items.reduce((a, x) => a + x.amount, 0) - i.discount + i.lateFee - i.payments.reduce((a, p) => a + p.amount, 0)
type Hit = { id: string; label: string; vars: Record<string, string>; apply?: (a: AutoAction, ctx: { counsellor: () => string }) => string | null }

function matches(db: Db, t: Tenant, trigger: Trigger, param: number): Hit[] {
  const day = today()
  const vars = (extra: Record<string, string>) => ({ school: t.name, date: nice(day), ...extra })
  const apps = db.applications.filter((a) => a.tenantId === t.id)
  const program = (id: string) => db.programs.find((p) => p.id === id)?.name ?? ''
  switch (trigger) {
    case 'NEW_ENQUIRY':
    case 'FOLLOW_UP_DUE':
    case 'OFFER_MADE': {
      const list = trigger === 'NEW_ENQUIRY' ? apps.filter((a) => a.stage === 'ENQUIRY' && a.createdAt.slice(0, 10) >= addDays(day, -param))
        : trigger === 'OFFER_MADE' ? apps.filter((a) => a.stage === 'OFFERED' && a.updatedAt.slice(0, 10) >= addDays(day, -param))
          : apps.filter((a) => a.followUpOn && a.followUpOn <= day && !['ENROLLED', 'REJECTED'].includes(a.stage))
      return list.map((a) => ({
        id: a.id, label: `${a.applicantName} · ${program(a.programId)}`, vars: vars({ parent: a.guardianName ?? 'Parent', student: a.applicantName, name: a.guardianName ?? a.applicantName, class: program(a.programId) }),
        apply: (act, ctx) => {
          if (act.kind === 'ASSIGN_COUNSELLOR') { if (a.counsellor && trigger !== 'FOLLOW_UP_DUE') return null; a.counsellor = a.counsellor ?? ctx.counsellor(); return `${a.applicantName} → ${a.counsellor}` }
          if (act.kind === 'SCHEDULE_FOLLOW_UP') { const d = addDays(day, act.days ?? 2); if (a.followUpOn && a.followUpOn > day) return null; a.followUpOn = d; return `${a.applicantName}: call on ${d}` }
          return 'msg'
        },
      }))
    }
    case 'FEE_OVERDUE':
      return byTenant(db.invoices, t.id).filter((i) => balance(i) > 0 && i.dueDate <= addDays(day, -param)).map((i) => {
        const l = db.learners.find((x) => x.id === i.learnerId); const g = l?.guardians[0]
        return { id: i.id, label: `${learnerName(db, i.learnerId)} · ${i.number} · ${Math.round(balance(i))} due`, vars: vars({ parent: g?.name ?? 'Parent', student: learnerName(db, i.learnerId), name: g?.name ?? 'Parent', amount: money(t, balance(i)), due: nice(i.dueDate) }),
          apply: (act) => {
            if (act.kind === 'ADD_LATE_FEE') { if (i.lateFee > 0) return null; i.lateFee = Math.max(0, act.amount ?? 100); return `${i.number}: late fee ${i.lateFee}` }
            if (act.kind === 'NOTIFY_GUARDIAN') { i.reminders = [...(i.reminders ?? []), new Date().toISOString()] }
            return 'msg'
          } }
      })
    case 'STUDENT_ABSENT': {
      const sheets = db.attendance.filter((s) => s.tenantId === t.id && s.date <= day)
      const last = sheets.reduce((m, s) => (s.date > m ? s.date : m), '')
      return sheets.filter((s) => s.date === last).flatMap((s) => Object.entries(s.marks).filter(([, v]) => v === 'A').map(([lid]) => {
        const l = db.learners.find((x) => x.id === lid); const g = l?.guardians[0]
        return { id: `${s.id}|${lid}`, label: `${learnerName(db, lid)} · absent ${last}`, vars: vars({ parent: g?.name ?? 'Parent', student: l?.firstName ?? 'your child', name: g?.name ?? "Parent", date: nice(last), class: db.sections.find((x) => x.id === s.sectionId)?.name ?? '' }) }
      }))
    }
    case 'STAFF_NOT_IN': {
      if (!t.weekDays.includes(((new Date().getDay() + 6) % 7) + 1)) return []
      const recs = staffAtt(db, t).filter((r) => r.date === day)
      const onLeave = db.leaveRequests.filter((r) => r.tenantId === t.id && r.status === 'APPROVED' && r.from <= day && day <= r.to).map((r) => r.staffId)
      return byTenant(db.staff, t.id).filter((s) => !recs.some((r) => r.staffId === s.id) && !onLeave.includes(s.id)).map((s) => ({ id: s.id, label: `${s.name} · ${s.designation}`, vars: vars({ name: s.name.split(' ')[0] }) }))
    }
    case 'BIRTHDAY_STUDENT':
      return byTenant(db.learners, t.id).filter((l) => l.dob?.slice(5) === day.slice(5)).map((l) => ({ id: l.id, label: `${l.firstName} ${l.lastName} turns ${Number(day.slice(0, 4)) - Number(l.dob.slice(0, 4))}`, vars: vars({ parent: l.guardians[0]?.name ?? 'Parent', student: l.firstName, name: l.firstName }) }))
    case 'BIRTHDAY_STAFF':
      return byTenant(db.staff, t.id).filter((s) => hrProfile(db, t, s).dob?.slice(5) === day.slice(5)).map((s) => ({ id: s.id, label: `${s.name} · ${s.department}`, vars: vars({ name: s.name.split(' ')[0] }) }))
    case 'BOOK_OVERDUE':
      return byTenant(db.loans, t.id).filter((l) => !l.returnedOn && l.dueOn <= addDays(day, -param)).map((l) => {
        const who = l.borrowerType === 'LEARNER' ? learnerName(db, l.borrowerId) : db.staff.find((s) => s.id === l.borrowerId)?.name ?? 'Staff'
        const book = db.books.find((b) => b.id === l.bookId)?.title ?? 'a library book'
        return { id: l.id, label: `${who} · “${book}” due ${l.dueOn}`, vars: vars({ parent: db.learners.find((x) => x.id === l.borrowerId)?.guardians[0]?.name ?? 'Parent', student: who, name: who, due: nice(l.dueOn) }) }
      })
    case 'LEAVE_PENDING':
      return db.leaveRequests.filter((r) => r.tenantId === t.id && r.status === 'PENDING' && r.appliedAt.slice(0, 10) <= addDays(day, -param)).map((r) => ({ id: r.id, label: `${db.staff.find((s) => s.id === r.staffId)?.name ?? 'Staff'} · ${r.days} day(s) from ${r.from}`, vars: vars({ name: db.staff.find((s) => s.id === r.staffId)?.name.split(' ')[0] ?? '' }) }))
  }
}
const nice = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
const money = (t: Tenant, n: number) => new Intl.NumberFormat(t.currency === "INR" ? "en-IN" : "en-GB", { style: "currency", currency: t.currency, maximumFractionDigits: 0 }).format(n)
const CH_LABEL = { WHATSAPP: "WhatsApp", SMS: "SMS", EMAIL: "Email", APP: "App" } as const
const fill = (msg: string, v: Record<string, string>) => msg.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? `{${k}}`)

const RECIPES: { key: string; name: string; trigger: Trigger; param?: number; actions: AutoAction[]; why: string }[] = [
  { key: 'welcome', name: 'Welcome every new enquiry', trigger: 'NEW_ENQUIRY', param: 2, why: 'Replies within minutes win more admissions', actions: [{ kind: 'NOTIFY_GUARDIAN', channel: 'WHATSAPP', message: 'Hi {parent}, thank you for your interest in {school}! Our counsellor will call you shortly. Reply VISIT to book a campus tour.' }, { kind: 'ASSIGN_COUNSELLOR' }, { kind: 'SCHEDULE_FOLLOW_UP', days: 2 }] },
  { key: 'fee7', name: 'Gentle fee reminder after 7 days', trigger: 'FEE_OVERDUE', param: 7, why: 'Collects dues without awkward calls', actions: [{ kind: 'NOTIFY_GUARDIAN', channel: 'WHATSAPP', message: 'Dear {parent}, a fee of {amount} for {student} was due on {due}. Please pay from the parent app. Thank you!' }] },
  { key: 'absent', name: 'Tell parents when a child is absent', trigger: 'STUDENT_ABSENT', why: 'Safety first — parents know within the hour', actions: [{ kind: 'NOTIFY_GUARDIAN', channel: 'SMS', message: 'Dear {parent}, {student} was marked absent today ({date}). If this is unexpected, please call the school office.' }] },
  { key: 'fee30', name: 'Late fee after 30 days overdue', trigger: 'FEE_OVERDUE', param: 30, why: 'Applies your fee policy consistently', actions: [{ kind: 'ADD_LATE_FEE', amount: 200 }, { kind: 'NOTIFY_ADMIN', channel: 'APP', message: 'Late fee added for {student} ({amount} outstanding).' }] },
  { key: 'followup', name: 'Morning list of calls for counsellors', trigger: 'FOLLOW_UP_DUE', why: 'No warm lead is forgotten', actions: [{ kind: 'NOTIFY_ADMIN', channel: 'APP', message: 'Call {parent} today about {student} ({class}).' }] },
  { key: 'offer', name: 'Nudge families with a pending offer', trigger: 'OFFER_MADE', param: 7, why: 'Fewer seats lapse unaccepted', actions: [{ kind: 'NOTIFY_GUARDIAN', channel: 'EMAIL', message: 'Dear {parent}, congratulations! {student} has an offer from {school}. Accept online to confirm the seat.' }, { kind: 'SCHEDULE_FOLLOW_UP', days: 3 }] },
  { key: 'bday', name: 'Birthday wishes for students', trigger: 'BIRTHDAY_STUDENT', why: 'Small touches build loyalty', actions: [{ kind: 'NOTIFY_GUARDIAN', channel: 'WHATSAPP', message: '🎂 Happy birthday, {student}! Wishing you a wonderful year ahead — everyone at {school}.' }] },
  { key: 'staffbday', name: 'Birthday wishes for staff', trigger: 'BIRTHDAY_STAFF', why: 'Recognition keeps teams happy', actions: [{ kind: 'NOTIFY_PERSON', channel: 'APP', message: '🎉 Happy birthday, {name}! Thank you for all you do at {school}.' }, { kind: 'NOTIFY_ADMIN', channel: 'APP', message: 'It’s {name}’s birthday today.' }] },
  { key: 'punch', name: 'Remind staff who haven’t punched in', trigger: 'STAFF_NOT_IN', why: 'Accurate attendance for payroll', actions: [{ kind: 'NOTIFY_PERSON', channel: 'APP', message: 'Good morning {name}, you haven’t punched in yet today. Tap Punch in when you arrive.' }] },
  { key: 'book', name: 'Overdue library book reminder', trigger: 'BOOK_OVERDUE', param: 3, why: 'Books come back to the shelf', actions: [{ kind: 'NOTIFY_GUARDIAN', channel: 'APP', message: '📚 {student}, your library book was due on {due}. Please return it this week.' }] },
  { key: 'leave', name: 'Escalate leave waiting for approval', trigger: 'LEAVE_PENDING', param: 2, why: 'Staff get answers on time', actions: [{ kind: 'NOTIFY_ADMIN', channel: 'APP', message: 'Leave request from {name} has been waiting — please approve or decline.' }] },
]

// Office staff with a custom role only see automations over data their role can see, and only set up or run ones over data they can manage.
function level(db: Db, user: User, tr: Trigger) { const role = user.roleId ? db.staffRoles.find((r) => r.id === user.roleId) : undefined; return user.roleId ? levelOf(role?.perms as Perms, TRIGGER_MODULE[tr]) : "manage" }
function mustManage(db: Db, user: User, tr: Trigger) { if (level(db, user, tr) !== "manage") throw new ApiError(403, `Your role cannot run automations for ${MODULES.find((m) => m.id === TRIGGER_MODULE[tr])?.label.toLowerCase()}. Ask the principal to change your access.`) }

function rules(db: GDb, t: Tenant) {
  db.autoRules ??= []; db.autoRuns ??= []
  if (once(db, `auto:${t.id}`)) {
    RECIPES.slice(0, 3).forEach((r, i) => db.autoRules!.push({ id: `${t.id}-rule-${i}`, tenantId: t.id, name: r.name, trigger: r.trigger, param: r.param, enabled: true, actions: r.actions, runs: 20 + Math.floor(rnd(r.key) * 40), actionsDone: 60 + Math.floor(rnd(r.key + 'a') * 200), lastRun: `${today()}T0${7 + i}:00:00`, createdAt: `${addDays(today(), -60)}T10:00:00Z`, recipe: r.key }))
    persist()
  }
  return db.autoRules.filter((r) => r.tenantId === t.id)
}

function execute(db: GDb, t: Tenant, user: User, rule: AutomationRule, dryRun: boolean): AutomationRun {
  const hits = matches(db, t, rule.trigger, rule.param ?? TRIGGERS[rule.trigger].param?.default ?? 0)
  const people = counsellors(db, t)
  let rr = Math.floor(rnd(rule.id + today()) * Math.max(1, people.length))
  const ctx = { counsellor: () => people[rr++ % Math.max(1, people.length)] ?? user.name }
  const lines: string[] = []
  let actions = 0
  let preview: string | undefined
  for (const h of hits) {
    for (const a of rule.actions) {
      const info = ACTIONS[a.kind]
      if (info.needsMessage) {
        const text = fill(a.message ?? '', h.vars)
        preview ??= text
        if (!dryRun) { h.apply?.(a, ctx); actions++ }
        if (lines.length < 40) lines.push(`${info.emoji} ${a.kind === 'NOTIFY_ADMIN' ? 'Office alert' : `${CH_LABEL[a.channel ?? "APP"]} to ${a.kind === 'NOTIFY_PERSON' ? h.vars.name : h.vars.parent ?? h.vars.name}`} — ${h.label}`)
      } else if (dryRun) {
        if (lines.length < 40) lines.push(`${info.emoji} ${info.label} — ${h.label}`)
      } else {
        const r = h.apply?.(a, ctx)
        if (r) { actions++; if (lines.length < 40) lines.push(`${info.emoji} ${r}`) }
      }
    }
  }
  const run: AutomationRun = { id: uid('run'), tenantId: t.id, ruleId: rule.id, ruleName: rule.name, at: new Date().toISOString(), dryRun, matched: hits.length, actions: dryRun ? hits.length * rule.actions.length : actions, lines, preview }
  if (!dryRun) {
    rule.runs++; rule.actionsDone += actions; rule.lastRun = run.at
    db.autoRuns!.unshift(run); db.autoRuns = db.autoRuns!.slice(0, 200)
    audit(db, user, `Ran automation “${rule.name}” — ${hits.length} matched, ${actions} actions (simulated messages)`, 'Automation')
    persist()
  }
  return run
}

const parseRule = (b: Partial<AutomationRule>) => {
  if (!b.name?.trim()) throw new ApiError(400, 'Give the automation a name')
  if (!b.trigger || !TRIGGERS[b.trigger]) throw new ApiError(400, 'Choose what starts it')
  const actions = (b.actions ?? []).filter((a) => ACTIONS[a.kind]).map((a) => ({ kind: a.kind, channel: a.channel, message: a.message?.slice(0, 600), days: a.days ? Math.max(1, Math.min(60, a.days)) : undefined, amount: a.amount ? Math.max(1, Math.min(100000, a.amount)) : undefined }))
  if (!actions.length) throw new ApiError(400, 'Add at least one action')
  if (actions.some((a) => ACTIONS[a.kind].needsMessage && !a.message?.trim())) throw new ApiError(400, 'Write the message for each notification')
  return { name: b.name.trim().slice(0, 80), trigger: b.trigger, param: b.param !== undefined ? Math.max(0, Math.min(365, Number(b.param) || 0)) : TRIGGERS[b.trigger].param?.default, actions }
}

export const marketingHandlers = [
  // ---------- marketing ----------
  http.get('/api/marketing', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const g = db as GDb
    const list = campaigns(g, tenant!).sort((a, b) => b.startOn.localeCompare(a.startOn)).map(view)
    const apps = byTenant(db.applications, tenant!.id)
    const sources = [...new Set(apps.map((a) => a.source))].map((s) => { const l = apps.filter((a) => a.source === s); const enrolled = l.filter((a) => a.stage === 'ENROLLED').length; return { source: s, leads: l.length, enrolled, rate: l.length ? Math.round((enrolled / l.length) * 100) : 0 } }).sort((a, b) => b.leads - a.leads)
    const ref = g.referral?.[tenant!.id] ?? { reward: tenant!.currency === 'INR' ? 2000 : 250, active: true }
    const referred = apps.filter((a) => a.source === 'Referral')
    const totals = list.filter((c) => c.status !== 'DRAFT').reduce((m, c) => ({ spent: m.spent + c.spent, reached: m.reached + c.stats.reached, leads: m.leads + c.stats.leads, admissions: m.admissions + c.stats.admissions }), { spent: 0, reached: 0, leads: 0, admissions: 0 })
    const byChannel = (Object.keys(CHANNELS) as Channel[]).map((ch) => { const cs = list.filter((c) => c.channel === ch && c.status !== 'DRAFT'); const spent = cs.reduce((a, c) => a + c.spent, 0); const leads = cs.reduce((a, c) => a + c.stats.leads, 0); const adm = cs.reduce((a, c) => a + c.stats.admissions, 0); return { channel: ch, campaigns: cs.length, spent, leads, admissions: adm, costPerLead: leads ? Math.round(spent / leads) : null } }).filter((x) => x.campaigns)
    return {
      currency: tenant!.currency, campaigns: list, totals, byChannel, sources,
      audiences: { ENQUIRIES: audienceSize(db, tenant!, 'ENQUIRIES'), PARENTS: audienceSize(db, tenant!, 'PARENTS'), ALUMNI: audienceSize(db, tenant!, 'ALUMNI'), PUBLIC: null },
      referral: { ...ref, referrals: referred.length, enrolled: referred.filter((a) => a.stage === 'ENROLLED').length, inProcess: referred.filter((a) => !['ENROLLED', 'REJECTED'].includes(a.stage)).length, recent: referred.slice(0, 6).map((a) => ({ id: a.id, applicant: a.applicantName, stage: a.stage, at: a.createdAt })) },
    }
  })),
  http.post('/api/marketing/campaigns', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as Partial<Campaign>
    if (!b.name?.trim()) throw new ApiError(400, 'Give the campaign a name')
    if (!b.channel || !CHANNELS[b.channel]) throw new ApiError(400, 'Choose a channel')
    if (CHANNELS[b.channel].direct && !b.message?.trim()) throw new ApiError(400, 'Write the message')
    campaigns(db as GDb, tenant!)
    const c: Campaign = {
      id: uid('cmp'), tenantId: tenant!.id, name: b.name.trim().slice(0, 80), goal: (b.goal ?? '').slice(0, 140), channel: b.channel, audience: b.audience ?? 'ENQUIRIES',
      status: b.status === 'SCHEDULED' ? 'SCHEDULED' : 'DRAFT', startOn: b.startOn || today(), endOn: b.endOn || addDays(b.startOn || today(), 14), budget: Math.max(0, Number(b.budget) || 0), spent: 0,
      subject: b.subject?.slice(0, 120), message: (b.message ?? '').slice(0, 1000), code: `UT${Math.floor(10000 + Math.random() * 89999)}`, stats: { reached: 0, delivered: 0, engaged: 0, leads: 0, admissions: 0 }, createdAt: new Date().toISOString(), createdBy: user.name,
    }
    ;(db as GDb).campaigns!.push(c)
    audit(db, user, `Created campaign “${c.name}”`, 'Marketing')
    persist()
    return view(c)
  })),
  http.put('/api/marketing/campaigns/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { status?: CampaignStatus; spent?: number }
    const c = campaigns(db as GDb, tenant!).find((x) => x.id === params.id)
    if (!c) throw new ApiError(404, 'Campaign not found')
    if (b.spent !== undefined) c.spent = Math.max(0, Number(b.spent) || 0)
    if (b.status && b.status !== c.status) {
      if (b.status === 'RUNNING' && c.stats.reached === 0) {
        // simulated launch: direct channels reach their audience now, others start with a share of estimated reach
        const size = audienceSize(db, tenant!, c.audience) ?? (c.channel === 'SOCIAL' ? 25000 : c.channel === 'PRINT' ? 80000 : 600)
        const r = rnd(c.id)
        const reached = CHANNELS[c.channel].direct ? size : Math.round(size * 0.25)
        c.stats = { reached, delivered: Math.round(reached * (CHANNELS[c.channel].direct ? 0.96 : 1)), engaged: Math.round(reached * (CHANNELS[c.channel].direct ? 0.45 + r * 0.2 : 0.03)), leads: Math.round(reached * (CHANNELS[c.channel].direct ? 0.05 : 0.002)), admissions: 0 }
        c.startOn = c.startOn > today() ? today() : c.startOn
      }
      c.status = b.status
      audit(db, user, `Campaign “${c.name}” → ${b.status.toLowerCase()}${b.status === 'RUNNING' ? ' (messages simulated in demo)' : ''}`, 'Marketing')
    }
    persist()
    return view(c)
  })),
  http.delete('/api/marketing/campaigns/:id', handle<{ id: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const g = db as GDb
    const c = campaigns(g, tenant!).find((x) => x.id === params.id)
    if (!c) throw new ApiError(404, 'Campaign not found')
    if (c.status !== 'DRAFT') throw new ApiError(409, 'Only drafts can be deleted — complete the campaign instead')
    g.campaigns = g.campaigns!.filter((x) => x !== c)
    persist()
    return { ok: true }
  })),
  http.put('/api/marketing/referral', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { reward?: number; active?: boolean }
    const g = db as GDb
    g.referral ??= {}
    const cur = g.referral[tenant!.id] ?? { reward: 2000, active: true }
    g.referral[tenant!.id] = { reward: b.reward !== undefined ? Math.max(0, Number(b.reward) || 0) : cur.reward, active: b.active ?? cur.active }
    audit(db, user, 'Updated the referral programme', 'Marketing')
    persist()
    return g.referral[tenant!.id]
  })),

  // ---------- automation ----------
  http.get('/api/automation', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const g = db as GDb
    const all = rules(g, tenant!)
    const list = all.filter((r) => level(db, user, r.trigger) !== "none")
    const allowedTriggers = (Object.keys(TRIGGERS) as Trigger[]).filter((tr) => level(db, user, tr) === "manage")
    const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString()
    const runs = g.autoRuns!.filter((r) => r.tenantId === tenant!.id && list.some((x) => x.id === r.ruleId))
    return {
      allowedTriggers, hidden: all.length - list.length,
      rules: list.map((r) => ({ ...r, canManage: allowedTriggers.includes(r.trigger), waiting: r.enabled ? matches(db, tenant!, r.trigger, r.param ?? TRIGGERS[r.trigger].param?.default ?? 0).length : null })),
      runs: runs.slice(0, 30),
      recipes: RECIPES.filter((x) => !all.some((r) => r.recipe === x.key) && allowedTriggers.includes(x.trigger)),
      stats: { active: list.filter((r) => r.enabled).length, runsThisWeek: runs.filter((r) => r.at >= weekAgo).length, actionsDone: list.reduce((a, r) => a + r.actionsDone, 0) },
    }
  })),
  http.post('/api/automation/rules', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as Partial<AutomationRule> & { recipe?: string }
    const g = db as GDb
    rules(g, tenant!)
    const r = b.recipe ? RECIPES.find((x) => x.key === b.recipe) : undefined
    const base = r ? { name: r.name, trigger: r.trigger, param: r.param, actions: r.actions } : parseRule(b)
    mustManage(db, user, base.trigger)
    const rule: AutomationRule = { id: uid('rule'), tenantId: tenant!.id, ...base, enabled: true, runs: 0, actionsDone: 0, createdAt: new Date().toISOString(), recipe: r?.key }
    g.autoRules!.push(rule)
    audit(db, user, `Turned on automation “${rule.name}”`, 'Automation')
    persist()
    return rule
  })),
  http.put('/api/automation/rules/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as Partial<AutomationRule>
    const rule = rules(db as GDb, tenant!).find((x) => x.id === params.id)
    if (!rule) throw new ApiError(404, 'Automation not found')
    mustManage(db, user, rule.trigger)
    if (b.trigger) mustManage(db, user, b.trigger)
    if (b.enabled !== undefined && Object.keys(b).length === 1) rule.enabled = b.enabled
    else Object.assign(rule, parseRule({ ...rule, ...b }), b.enabled !== undefined ? { enabled: b.enabled } : {})
    audit(db, user, `${b.enabled === false ? 'Paused' : 'Updated'} automation “${rule.name}”`, 'Automation')
    persist()
    return rule
  })),
  http.delete('/api/automation/rules/:id', handle<{ id: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const g = db as GDb
    rules(g, tenant!)
    const rule = g.autoRules!.find((x) => x.id === params.id && x.tenantId === tenant!.id)
    if (!rule) throw new ApiError(404, 'Automation not found')
    mustManage(db, user, rule.trigger)
    g.autoRules = g.autoRules!.filter((x) => x !== rule)
    audit(db, user, `Deleted automation “${rule.name}”`, 'Automation')
    persist()
    return { ok: true }
  })),
  http.post('/api/automation/rules/:id/run', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { dryRun } = (await request.json()) as { dryRun?: boolean }
    const rule = rules(db as GDb, tenant!).find((x) => x.id === params.id)
    if (!rule) throw new ApiError(404, 'Automation not found')
    if (dryRun === false) mustManage(db, user, rule.trigger)
    else if (level(db, user, rule.trigger) === "none") throw new ApiError(403, "Your role cannot see this automation")
    return execute(db as GDb, tenant!, user, rule, dryRun !== false)
  })),
  http.post('/api/automation/preview', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as Partial<AutomationRule>
    const base = parseRule(b)
    mustManage(db, user, base.trigger)
    return execute(db as GDb, tenant!, user, { id: 'preview', tenantId: tenant!.id, enabled: true, runs: 0, actionsDone: 0, createdAt: '', ...base }, true)
  })),
]
