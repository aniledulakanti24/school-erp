// Phase 3c mock API: doctoral lifecycle and accreditation / statutory report builders.
import { http } from 'msw'
import { persist } from './db'
import type { Db } from './seed'
import { examinableCourses } from './seed-phase2'
import { ApiError, attendanceStats, audit, auth, byTenant, handle, pct, requireRole } from './handlers'
import { invoiceView } from './handlers-phase2'
import { ensureIssued } from './handlers-phase3b'
import { containment } from './ai/grading'
import { passMark } from '@/lib/frameworks'
import type { Credential, PhdRecord, Publication, ResearchStage, Tenant, User } from '@/types'

const now = () => new Date().toISOString()
const ORDER: ResearchStage[] = ['COURSEWORK', 'SYNOPSIS', 'DATA_COLLECTION', 'WRITING', 'PRE_SUBMISSION', 'UNDER_REVIEW', 'VIVA', 'AWARDED']

function access(db: Db, user: User, learnerId: string) {
  const r = db.research.find((x) => x.learnerId === learnerId && x.tenantId === user.tenantId)
  const rec = db.phd.find((x) => x.learnerId === learnerId)
  if (!r || !rec) throw new ApiError(404, 'Doctoral record not found')
  const supervisor = user.role === 'FACULTY' && (r.supervisorId === user.personId || r.coSupervisorId === user.personId)
  const scholar = user.role === 'STUDENT' && user.personId === learnerId
  if (!(user.role === 'INST_ADMIN' || supervisor || scholar)) throw new ApiError(403, 'Not your scholar')
  return { r, rec, supervisor, scholar, admin: user.role === 'INST_ADMIN' }
}

function view(db: Db, user: User, learnerId: string) {
  const { r, rec, supervisor, scholar, admin } = access(db, user, learnerId)
  const l = db.learners.find((x) => x.id === learnerId)!
  return {
    profile: { ...r, scholarName: `${l.firstName} ${l.lastName}`, programName: db.programs.find((p) => p.id === l.programId)?.name, supervisorName: db.staff.find((s) => s.id === r.supervisorId)?.name },
    record: rec, can: { supervisor, scholar, admin },
    degree: rec.degreeCredentialId ? db.credentials.find((c) => c.id === rec.degreeCredentialId) : null,
  }
}

const level = (p: number): 0 | 1 | 2 | 3 => (p <= 10 ? 0 : p <= 40 ? 1 : p <= 60 ? 2 : 3)

export const researchHandlers = [
  http.get('/api/phd/:learnerId', handle<{ learnerId: string }>(({ request, params }) => {
    const { db, user } = auth(request)
    return view(db, user, params.learnerId)
  })),

  http.post('/api/phd/:learnerId/:action', handle<{ learnerId: string; action: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    const { r, rec, supervisor, scholar, admin } = access(db, user, params.learnerId)
    const b = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const s = (k: string) => String(b[k] ?? '').trim()
    const stage = ORDER.indexOf(r.stage)
    switch (params.action) {
      case 'report': {
        if (!scholar) throw new ApiError(403, 'Only the scholar submits progress reports')
        if (!s('summary')) throw new ApiError(400, 'Summarise the work done')
        const d = new Date()
        rec.reports.push({ id: `rep-${Date.now().toString(36)}`, period: `H${d.getMonth() < 6 ? 1 : 2} ${d.getFullYear()}`, submittedAt: now(), summary: s('summary'), nextPlan: s('nextPlan'), status: 'SUBMITTED' })
        break
      }
      case 'review-report': {
        if (!(supervisor || admin)) throw new ApiError(403, 'Only the supervisor reviews reports')
        const rep = rec.reports.find((x) => x.id === s('reportId'))
        if (!rep) throw new ApiError(404, 'Report not found')
        rep.status = s('status') === 'REVISE' ? 'REVISE' : 'ACCEPTED'
        rep.remarks = s('remarks')
        break
      }
      case 'meeting': {
        if (!(supervisor || admin)) throw new ApiError(403, 'Only the supervisor or research office records meetings')
        const type = s('type') as 'RAC' | 'DRC' | 'PRE_SUBMISSION'
        if (!['RAC', 'DRC', 'PRE_SUBMISSION'].includes(type) || !s('date')) throw new ApiError(400, 'Choose meeting type and date')
        rec.meetings.push({ id: `mt-${Date.now().toString(36)}`, type, date: s('date'), members: s('members').split(',').map((x) => x.trim()).filter(Boolean), outcome: (s('outcome') as 'SATISFACTORY' | 'REVISE' | 'PENDING') || 'PENDING', minutes: s('minutes') })
        if (type === 'PRE_SUBMISSION' && s('outcome') === 'SATISFACTORY') {
          if (stage < ORDER.indexOf('PRE_SUBMISSION')) r.stage = 'PRE_SUBMISSION'
          r.milestones.forEach((m) => { if (/pre-submission/i.test(m.label)) m.done = true })
        }
        break
      }
      case 'publication': {
        if (!(scholar || supervisor)) throw new ApiError(403, 'Only the scholar or supervisor adds publications')
        if (!s('title') || !s('venue')) throw new ApiError(400, 'Title and venue are required')
        rec.publications.push({ id: `pub-${Date.now().toString(36)}`, title: s('title'), venue: s('venue'), year: Number(b.year) || new Date().getFullYear(), doi: s('doi') || undefined, indexed: (s('indexed') as Publication['indexed']) || 'OTHER', type: (s('type') as Publication['type']) || 'JOURNAL', source: 'MANUAL' })
        r.publications = rec.publications.length
        break
      }
      case 'orcid': {
        if (!scholar) throw new ApiError(403, 'Only the scholar can connect ORCID')
        const fresh = ([
          { id: `pub-${Date.now().toString(36)}a`, title: `${r.topic.split(' ').slice(0, 4).join(' ')}: a benchmark dataset`, venue: 'Scientific Data', year: new Date().getFullYear(), doi: `10.1038/s41597-${new Date().getFullYear()}-0${Math.floor(Math.random() * 9000 + 1000)}`, indexed: 'WOS', type: 'JOURNAL', source: 'ORCID' },
        ] as Publication[]).filter((p) => !rec.publications.some((x) => x.title === p.title))
        rec.publications.push(...fresh)
        r.publications = rec.publications.length
        audit(db, user, `Synced ${fresh.length} publication(s) from ORCID ${rec.orcid} (sandbox)`, 'Research')
        persist()
        return { imported: fresh.length, ...view(db, user, params.learnerId) }
      }
      case 'thesis': {
        if (!scholar) throw new ApiError(403, 'Only the scholar submits the thesis')
        if (stage < ORDER.indexOf('PRE_SUBMISSION') || !rec.meetings.some((m) => m.type === 'PRE_SUBMISSION' && m.outcome === 'SATISFACTORY')) throw new ApiError(400, 'A satisfactory pre-submission seminar is required before submitting the thesis')
        if (rec.thesis && rec.thesis.status !== 'REVISION') throw new ApiError(409, 'Thesis already submitted')
        if (!s('title') || s('abstract').length < 100) throw new ApiError(400, 'Give the title and an abstract of at least 100 characters')
        const text = `${s('abstract')} ${s('text')}`
        // similarity: other theses, lessons and research topics in the institution’s repository
        const sources: { source: string; text: string }[] = [
          ...db.phd.filter((x) => x.learnerId !== r.learnerId && x.thesis).map((x) => ({ source: `Thesis: ${x.thesis!.title}`, text: `${x.thesis!.abstract} ${x.thesis!.text}` })),
          ...db.lessons.filter((x) => x.tenantId === tenant!.id).map((x) => ({ source: `Course material: ${x.title}`, text: x.body })),
        ]
        const matches = sources.map((x) => ({ source: x.source, score: Math.round(containment(text, x.text) * 100) })).filter((m) => m.score >= 2).sort((a, b) => b.score - a.score).slice(0, 5)
        const similarity = Math.min(100, matches.reduce((a, m) => a + m.score, 0))
        const lv = level(similarity)
        rec.thesis = { title: s('title'), abstract: s('abstract'), text: s('text'), submittedAt: now(), similarity, level: lv, matches, status: lv >= 2 ? 'REVISION' : 'UNDER_EVALUATION' }
        if (lv < 2) {
          r.stage = 'UNDER_REVIEW'
          r.milestones.forEach((m) => { if (/thesis submission/i.test(m.label)) m.done = true })
        }
        audit(db, user, `Thesis submitted — similarity ${similarity}% (UGC level ${lv})`, 'Research')
        break
      }
      case 'examiner': {
        if (!admin) throw new ApiError(403, 'Examiners are appointed by the controller of examinations')
        if (!rec.thesis || rec.thesis.status === 'REVISION') throw new ApiError(400, 'No thesis under evaluation')
        if (!s('name') || !s('affiliation')) throw new ApiError(400, 'Name and affiliation are required')
        rec.examiners.push({ id: `ex-${Date.now().toString(36)}`, name: s('name'), affiliation: s('affiliation'), type: (s('type') as 'EXTERNAL_INDIA') || 'EXTERNAL_INDIA', status: 'INVITED' })
        break
      }
      case 'examiner-report': {
        if (!admin) throw new ApiError(403, 'Only the examination office records reports')
        const ex = rec.examiners.find((x) => x.id === s('examinerId'))
        if (!ex) throw new ApiError(404, 'Examiner not found')
        const rcm = s('recommendation') as 'ACCEPT' | 'MINOR' | 'MAJOR' | 'REJECT'
        if (!['ACCEPT', 'MINOR', 'MAJOR', 'REJECT'].includes(rcm)) throw new ApiError(400, 'Choose a recommendation')
        ex.recommendation = rcm
        ex.status = 'REPORTED'
        ex.reportedAt = now()
        break
      }
      case 'viva': {
        if (!admin) throw new ApiError(403, 'Only the examination office schedules the viva')
        if (rec.examiners.length < 2 || rec.examiners.some((e) => e.status !== 'REPORTED')) throw new ApiError(400, 'All (at least two) examiner reports must be received first')
        if (rec.examiners.some((e) => e.recommendation === 'REJECT' || e.recommendation === 'MAJOR')) throw new ApiError(400, 'An examiner asked for major revision or rejection — the thesis must be revised and re-examined')
        if (!s('date')) throw new ApiError(400, 'Choose the viva date')
        rec.viva = { date: s('date'), panel: s('panel').split(',').map((x) => x.trim()).filter(Boolean), mode: s('mode') === 'IN_PERSON' ? 'IN_PERSON' : 'HYBRID' }
        rec.thesis!.status = 'VIVA_SCHEDULED'
        r.stage = 'VIVA'
        break
      }
      case 'viva-outcome': {
        if (!admin) throw new ApiError(403, 'Only the examination office records the viva outcome')
        if (!rec.viva) throw new ApiError(400, 'No viva scheduled')
        const outcome = s('outcome') === 'DEFERRED' ? 'DEFERRED' : 'PASSED'
        rec.viva.outcome = outcome
        if (outcome === 'PASSED') {
          r.stage = 'AWARDED'
          rec.thesis!.status = 'AWARDED'
          rec.awardedOn = now().slice(0, 10)
          r.milestones.forEach((m) => { m.done = true })
          const statusIndex = Math.max(0, ...db.credentials.filter((c) => c.tenantId === tenant!.id).map((c) => c.statusIndex)) + 1
          const cred: Credential = { id: `cred-${tenant!.id}-phd-${Date.now().toString(36)}`, tenantId: tenant!.id, learnerId: r.learnerId, template: 'DOCTORAL_DEGREE', title: 'Doctor of Philosophy', issuedAt: now(), issuedBy: user.name, vc: null, statusIndex, status: 'ACTIVE', shared: true }
          db.credentials.push(cred)
          rec.degreeCredentialId = cred.id
          await ensureIssued(db)
          audit(db, user, `Viva passed — PhD awarded to ${db.learners.find((l) => l.id === r.learnerId)?.firstName}; degree credential ${cred.id} signed`, 'Research')
        }
        break
      }
      default:
        throw new ApiError(404, 'Unknown action')
    }
    persist()
    return view(db, user, params.learnerId)
  })),

  // ================= Accreditation =================
  http.get('/api/accreditation', handle(({ request }) => {
    const { user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    return reportsFor(tenant!)
  })),

  http.get('/api/accreditation/:code', handle<{ code: string }>(({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    if (!reportsFor(tenant!).some((r) => r.code === params.code)) throw new ApiError(404, 'Report not available for this institution')
    audit(db, user, `Generated ${params.code} report`, 'Accreditation')
    return buildReport(db, tenant!, params.code)
  })),
]

function reportsFor(t: Tenant) {
  if (t.type === 'SCHOOL') return t.country === 'IN' ? [{ code: 'UDISE', name: 'UDISE+ school data capture', body: 'Ministry of Education, India' }] : [{ code: 'ESG', name: 'School self-evaluation', body: 'Inspection framework' }]
  const list = t.country === 'IN'
    ? [{ code: 'AISHE', name: 'AISHE annual return', body: 'Ministry of Education, India' }, { code: 'NIRF', name: 'NIRF ranking data', body: 'National Institutional Ranking Framework' }, { code: 'NAAC', name: 'NAAC SSR / AQAR metrics', body: 'National Assessment and Accreditation Council' }]
    : [{ code: 'ESG', name: 'ESG self-assessment (Bologna)', body: 'European Standards and Guidelines' }]
  if (t.type === 'COLLEGE' && t.country === 'IN') list.push({ code: 'NBA', name: 'NBA SAR — outcome attainment', body: 'National Board of Accreditation' })
  // international returns — for US/UK campuses, partners and global rankings
  list.push({ code: 'IPEDS', name: 'IPEDS-style return (US)', body: 'NCES · Fall Enrollment, Completions, HR, Finance' }, { code: 'HESA', name: 'HESA-style return (UK)', body: 'Jisc HESA · Student, Staff and Graduate Outcomes' })
  return list
}

type Metric = { label: string; value: string | number; benchmark?: string; status: 'GOOD' | 'WATCH' | 'GAP'; source: string }

function buildReport(db: Db, t: Tenant, code: string) {
  const learners = byTenant(db.learners, t.id).filter((l) => l.status === 'ACTIVE')
  const staff = byTenant(db.staff, t.id).filter((s) => s.department !== 'Administration')
  const phdFaculty = staff.filter((s) => /phd/i.test(s.qualification) && !/pursuing/i.test(s.qualification)).length
  const women = learners.filter((l) => l.gender === 'F').length
  const stats = attendanceStats(db, t.id)
  const allAtt = [...stats.values()].reduce((a, s) => ({ present: a.present + s.present, total: a.total + s.total }), { present: 0, total: 0 })
  const pm = passMark(t.framework)
  const published = db.assessments.filter((a) => a.tenantId === t.id && a.status === 'PUBLISHED')
  const markVals: number[] = []
  db.marks.filter((m) => m.tenantId === t.id && published.some((a) => a.id === m.assessmentId)).forEach((m) => {
    const a = published.find((x) => x.id === m.assessmentId)!
    Object.values(m.marks).forEach((v) => { if (typeof v === 'number') markVals.push((v / a.maxMarks) * 100) })
  })
  const passRate = markVals.length ? Math.round((markVals.filter((v) => v >= pm).length / markVals.length) * 1000) / 10 : null
  const invs = byTenant(db.invoices, t.id).map((i) => invoiceView(db, i))
  const billed = invs.reduce((a, i) => a + i.net, 0)
  const collected = invs.reduce((a, i) => a + i.paid, 0)
  const pubs = db.phd.filter((p) => p.tenantId === t.id).flatMap((p) => p.publications)
  const indexed = pubs.filter((p) => p.indexed === 'SCOPUS' || p.indexed === 'WOS').length
  const scholars = byTenant(db.research, t.id)
  const awarded = scholars.filter((r) => r.stage === 'AWARDED').length
  const ratio = staff.length ? Math.round((learners.length / staff.length) * 10) / 10 : 0
  const books = byTenant(db.books, t.id).reduce((a, b) => a + b.copies, 0)
  const loans = byTenant(db.loans, t.id).length
  const lessons = byTenant(db.lessons, t.id).length
  const credentials = byTenant(db.credentials, t.id).filter((c) => c.status === 'ACTIVE').length
  const drives = byTenant(db.placementDrives, t.id)
  const apps = db.placementApplications.filter((a) => drives.some((d) => d.id === a.driveId))
  const offered = new Set(apps.filter((a) => a.status === 'OFFERED' || a.status === 'ACCEPTED').map((a) => a.learnerId)).size
  const finalYear = learners.filter((l) => (db.sections.find((s) => s.id === l.sectionId)?.semester ?? 0) >= 7 || (l.level === 'PG' && (db.sections.find((s) => s.id === l.sectionId)?.semester ?? 0) >= 3)).length
  const st = (ok: boolean, watch?: boolean): Metric['status'] => (ok ? 'GOOD' : watch ? 'WATCH' : 'GAP')
  const byLevel = Object.entries(learners.reduce<Record<string, { m: number; f: number }>>((acc, l) => { const k = l.level; acc[k] ??= { m: 0, f: 0 }; if (l.gender === 'F') acc[k].f++; else acc[k].m++; return acc }, {}))

  const common = {
    enrol: { label: 'Total enrolment', value: learners.length, status: 'GOOD' as const, source: 'Learners (active)' },
    women: { label: 'Women among learners', value: `${Math.round((women / Math.max(1, learners.length)) * 100)}%`, benchmark: '≥ 50% for full NIRF diversity score', status: st(women / Math.max(1, learners.length) >= 0.5, women / Math.max(1, learners.length) >= 0.4), source: 'Learner gender' },
    ratio: { label: 'Student–teacher ratio', value: `${ratio} : 1`, benchmark: t.type === 'SCHOOL' ? '≤ 30 : 1 (RTE)' : '≤ 20 : 1 (AICTE/UGC)', status: st(ratio <= (t.type === 'SCHOOL' ? 30 : 20), ratio <= (t.type === 'SCHOOL' ? 35 : 25)), source: 'Learners ÷ teaching staff' },
    phd: { label: 'Faculty with PhD', value: `${Math.round((phdFaculty / Math.max(1, staff.length)) * 100)}%`, benchmark: '≥ 50% for strong NIRF TLR', status: st(phdFaculty / Math.max(1, staff.length) >= 0.5, phdFaculty / Math.max(1, staff.length) >= 0.3), source: 'Staff qualifications' },
    att: { label: 'Average attendance', value: `${pct(allAtt) ?? '—'}%`, benchmark: '≥ 75% (eligibility for exams)', status: st((pct(allAtt) ?? 0) >= 85, (pct(allAtt) ?? 0) >= 75), source: 'Attendance register' },
    pass: { label: 'Pass rate (published assessments)', value: passRate === null ? '—' : `${passRate}%`, benchmark: '≥ 90%', status: st((passRate ?? 0) >= 90, (passRate ?? 0) >= 75), source: `Marks ≥ pass mark ${pm}%` },
    fees: { label: 'Fee collection', value: `${billed ? Math.round((collected / billed) * 100) : 0}%`, status: st(collected / Math.max(1, billed) >= 0.9, collected / Math.max(1, billed) >= 0.75), source: 'Invoices & payments' },
    library: { label: 'Library volumes / loans per learner', value: `${books} / ${(loans / Math.max(1, learners.length)).toFixed(1)}`, status: st(loans / Math.max(1, learners.length) >= 1, true), source: 'Library catalogue & circulation' },
    digital: { label: 'Digital learning: lessons / signed credentials', value: `${lessons} / ${credentials}`, status: 'GOOD' as const, source: 'LMS & credential ledger' },
  }
  const sections: { title: string; metrics: Metric[] }[] = []
  if (code === 'UDISE') {
    sections.push({ title: 'Enrolment by stage and gender', metrics: byLevel.map(([lv, v]) => ({ label: lv.replace('_', ' ').toLowerCase(), value: `${v.m + v.f} (girls ${v.f}, boys ${v.m})`, status: 'GOOD', source: 'Learners' })) })
    sections.push({ title: 'Teachers & infrastructure', metrics: [{ label: 'Teachers', value: staff.length, status: 'GOOD', source: 'Staff' }, common.ratio, { label: 'Classrooms (sections)', value: byTenant(db.sections, t.id).length, status: 'GOOD', source: 'Sections' }, common.library, { label: 'Transport routes / riders', value: `${byTenant(db.busRoutes, t.id).length} / ${byTenant(db.busRoutes, t.id).reduce((a, r) => a + Object.keys(r.riders).length, 0)}`, status: 'GOOD', source: 'Transport' }] })
    sections.push({ title: 'Learning outcomes & participation', metrics: [common.att, common.pass, { label: 'Learners with APAAR ID', value: `${Math.round((learners.filter((l) => l.apaarId).length / Math.max(1, learners.length)) * 100)}%`, benchmark: '100% (APAAR mandate)', status: st(learners.every((l) => l.apaarId), true), source: 'Learner IDs' }, { label: 'Holistic Progress Cards completed', value: db.hpc.filter((h) => h.tenantId === t.id && Object.keys(h.teacher).length >= 6).length, status: 'WATCH', source: 'HPC' }] })
  } else if (code === 'AISHE') {
    sections.push({ title: 'Students by level and gender', metrics: byLevel.map(([lv, v]) => ({ label: lv, value: `${v.m + v.f} (women ${v.f}, men ${v.m})`, status: 'GOOD', source: 'Learners' })) })
    sections.push({ title: 'Teaching staff', metrics: [{ label: 'Teaching staff', value: staff.length, status: 'GOOD', source: 'Staff' }, common.phd, common.ratio] })
    sections.push({ title: 'Programmes & examination', metrics: [{ label: 'Programmes offered', value: byTenant(db.programs, t.id).length, status: 'GOOD', source: 'Programmes' }, common.pass, { label: 'PhD scholars / awarded', value: `${scholars.length} / ${awarded}`, status: 'GOOD', source: 'Research' }] })
  } else if (code === 'NIRF') {
    sections.push({ title: 'TLR — Teaching, learning & resources', metrics: [common.enrol, common.ratio, common.phd, common.library] })
    sections.push({ title: 'RP — Research & professional practice', metrics: [{ label: 'Publications (all / Scopus-WoS)', value: `${pubs.length} / ${indexed}`, benchmark: '≥ 1 indexed paper per faculty per year', status: st(indexed >= staff.length, indexed > 0), source: 'Doctoral publication records' }, { label: 'Publications per faculty', value: (pubs.length / Math.max(1, staff.length)).toFixed(2), status: st(pubs.length / Math.max(1, staff.length) >= 1, true), source: 'Publications ÷ faculty' }] })
    sections.push({ title: 'GO — Graduation outcomes', metrics: [common.pass, { label: 'Placement (final-year learners with an offer)', value: finalYear ? `${Math.round((offered / finalYear) * 100)}%` : '—', benchmark: '≥ 80%', status: st(offered / Math.max(1, finalYear) >= 0.8, offered / Math.max(1, finalYear) >= 0.5), source: 'Placement drives' }, { label: 'PhDs awarded', value: awarded, status: st(awarded > 0, true), source: 'Research' }] })
    sections.push({ title: 'OI — Outreach & inclusivity', metrics: [common.women, { label: 'Learners from other states / countries', value: `${Math.round((learners.filter((l) => l.nationality !== t.country).length / Math.max(1, learners.length)) * 100)}%`, status: 'WATCH', source: 'Learner nationality' }] })
    sections.push({ title: 'PR — Perception', metrics: [{ label: 'Peer & employer perception', value: 'Survey-based (external)', status: 'WATCH', source: 'Collected by NIRF' }] })
  } else if (code === 'NAAC') {
    sections.push({ title: 'Criterion II — Teaching-learning & evaluation', metrics: [common.ratio, common.phd, common.att, common.pass] })
    sections.push({ title: 'Criterion III — Research, innovation & extension', metrics: [{ label: 'Research publications', value: pubs.length, status: st(pubs.length > staff.length / 2, pubs.length > 0), source: 'Publications' }, { label: 'PhD scholars', value: scholars.length, status: 'GOOD', source: 'Research' }] })
    sections.push({ title: 'Criterion IV — Infrastructure & learning resources', metrics: [common.library, common.digital] })
    sections.push({ title: 'Criterion V — Student support & progression', metrics: [{ label: 'Scholarships & concessions', value: invs.filter((i) => i.discount > 0).length, status: 'GOOD', source: 'Fee concessions' }, { label: 'Hostel residents', value: byTenant(db.hostelAllocations, t.id).filter((a) => a.status === 'ACTIVE').length, status: 'GOOD', source: 'Hostel' }, { label: 'Placement offers', value: offered, status: st(offered > 0, true), source: 'Placements' }] })
    sections.push({ title: 'Criterion VI — Governance & management', metrics: [common.fees, { label: 'e-Governance: audited actions in the last 30 days', value: byTenant(db.audit, t.id).length, status: 'GOOD', source: 'Audit log' }] })
  } else if (code === 'NBA') {
    const rows: Metric[] = []
    for (const s of byTenant(db.sections, t.id).filter((x) => x.semester)) {
      const final = published.filter((a) => a.programIds.includes(s.programId))
      for (const c of examinableCourses(db, s.id).slice(0, 3)) {
        const vals: number[] = []
        final.forEach((a) => { const m = db.marks.find((x) => x.id === `${a.id}|${s.id}|${c.id}`); if (m) Object.values(m.marks).forEach((v) => { if (typeof v === 'number') vals.push((v / a.maxMarks) * 100) }) })
        if (!vals.length) continue
        const share = vals.filter((v) => v >= 60).length / vals.length
        const lvl = share >= 0.7 ? 3 : share >= 0.6 ? 2 : share >= 0.5 ? 1 : 0
        rows.push({ label: `${s.name} · ${c.name}`, value: `Level ${lvl} (${Math.round(share * 100)}% ≥ target)`, benchmark: 'Level 2+ for all COs', status: st(lvl >= 2, lvl === 1), source: 'Direct assessment (marks)' })
      }
    }
    sections.push({ title: 'Criterion 3 — Course outcome attainment', metrics: rows.slice(0, 20) })
    sections.push({ title: 'Criterion 5 — Faculty information', metrics: [common.ratio, common.phd] })
  } else if (code === 'IPEDS') {
    const ftUG = learners.filter((l) => l.level === 'UG').length
    const ftPG = learners.filter((l) => l.level === 'PG' || l.level === 'PHD').length
    const intl = learners.filter((l) => l.nationality !== t.country).length
    sections.push({ title: 'Fall Enrollment (EF)', metrics: [{ label: 'Undergraduate, full-time', value: ftUG, status: 'GOOD', source: 'Learners (UG)' }, { label: 'Graduate, full-time', value: ftPG, status: 'GOOD', source: 'Learners (PG + PhD)' }, { label: 'Women', value: `${Math.round((women / Math.max(1, learners.length)) * 100)}%`, status: 'GOOD', source: 'Learner gender' }, { label: 'Nonresident (international)', value: `${intl} (${Math.round((intl / Math.max(1, learners.length)) * 100)}%)`, status: 'GOOD', source: 'Learner nationality' }] })
    sections.push({ title: 'Completions (C) & Graduation Rates (GR)', metrics: [common.pass, { label: 'Doctoral degrees conferred', value: awarded, status: 'GOOD', source: 'Research' }, { label: 'Placement of final-year learners', value: finalYear ? `${Math.round((offered / finalYear) * 100)}%` : '—', status: st(offered / Math.max(1, finalYear) >= 0.7, true), source: 'Placements' }] })
    sections.push({ title: 'Human Resources (HR)', metrics: [{ label: 'Instructional staff', value: staff.length, status: 'GOOD', source: 'Staff' }, common.phd, { label: 'Student-to-faculty ratio', value: `${ratio} to 1`, benchmark: 'US median ≈ 14 to 1', status: st(ratio <= 18, ratio <= 25), source: 'Learners ÷ teaching staff' }] })
    sections.push({ title: 'Finance (F) & Student Financial Aid (SFA)', metrics: [{ label: 'Tuition and fees billed', value: billed.toLocaleString(), status: 'GOOD', source: `Invoices (${t.currency})` }, common.fees, { label: 'Learners receiving a concession or scholarship', value: `${Math.round((new Set(invs.filter((i) => i.discount > 0).map((i) => i.learnerId)).size / Math.max(1, learners.length)) * 100)}%`, status: 'GOOD', source: 'Fee concessions' }] })
  } else if (code === 'HESA') {
    const levels = Object.fromEntries(byLevel)
    sections.push({ title: 'Student record — headcount by level of study', metrics: [{ label: 'First degree (UG)', value: (levels.UG?.m ?? 0) + (levels.UG?.f ?? 0), status: 'GOOD', source: 'Learners' }, { label: 'Postgraduate taught (PG)', value: (levels.PG?.m ?? 0) + (levels.PG?.f ?? 0), status: 'GOOD', source: 'Learners' }, { label: 'Postgraduate research (PhD)', value: (levels.PHD?.m ?? 0) + (levels.PHD?.f ?? 0), status: 'GOOD', source: 'Learners' }, { label: 'Non-UK domicile', value: `${Math.round((learners.filter((l) => l.nationality !== 'GB').length / Math.max(1, learners.length)) * 100)}%`, status: 'GOOD', source: 'Learner nationality' }] })
    sections.push({ title: 'Continuation & attainment', metrics: [common.att, common.pass, { label: 'Learners withdrawn this year', value: byTenant(db.learners, t.id).filter((l) => l.status === 'WITHDRAWN').length, status: 'GOOD', source: 'Learner status' }] })
    sections.push({ title: 'Staff record', metrics: [{ label: 'Academic staff (FTE)', value: staff.length, status: 'GOOD', source: 'Staff' }, common.phd, common.ratio] })
    sections.push({ title: 'Graduate Outcomes (15 months)', metrics: [{ label: 'In work or further study (proxy: accepted placement offers)', value: finalYear ? `${Math.round((offered / finalYear) * 100)}%` : '—', benchmark: 'UK sector ≈ 88%', status: st(offered / Math.max(1, finalYear) >= 0.8, offered > 0), source: 'Placements · survey needed for full return' }] })
  } else {
    sections.push({ title: 'ESG 1.3–1.4 — Student-centred learning, admission & progression', metrics: [common.enrol, common.att, common.pass, common.women] })
    sections.push({ title: 'ESG 1.5–1.6 — Teaching staff & learning resources', metrics: [common.ratio, common.phd, common.library, common.digital] })
    sections.push({ title: 'ESG 1.7–1.8 — Information management & public information', metrics: [{ label: 'Verifiable credentials issued', value: credentials, status: 'GOOD', source: 'Credential ledger' }, common.fees] })
  }
  const all = sections.flatMap((s) => s.metrics)
  return { code, institution: t.name, generatedAt: now(), sections, summary: { good: all.filter((m) => m.status === 'GOOD').length, watch: all.filter((m) => m.status === 'WATCH').length, gap: all.filter((m) => m.status === 'GAP').length } }
}

export type { PhdRecord }
