// Phase 3c demo data: doctoral lifecycle records that match each scholar's stage.
import type { Db } from './seed'
import type { PhdRecord, Publication, ResearchStage } from '@/types'

const ORDER: ResearchStage[] = ['COURSEWORK', 'SYNOPSIS', 'DATA_COLLECTION', 'WRITING', 'PRE_SUBMISSION', 'UNDER_REVIEW', 'VIVA', 'AWARDED']
const VENUES: [string, Publication['indexed']][] = [['IEEE Access', 'SCOPUS'], ['Journal of Physics: Conference Series', 'SCOPUS'], ['Applied Energy', 'WOS'], ['ACM Computing Surveys', 'WOS'], ['Indian Journal of Science and Technology', 'UGC_CARE'], ['Proc. IEEE ICASSP', 'SCOPUS']]
const iso = (now: Date, days: number) => { const d = new Date(now); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10) }

export function seedResearch(db: Db, now: Date) {
  for (const r of db.research) {
    const stage = ORDER.indexOf(r.stage)
    const sup = db.staff.find((s) => s.id === r.supervisorId)?.name ?? 'Supervisor'
    const members = [sup, ...db.staff.filter((s) => s.tenantId === r.tenantId && s.isSupervisor && s.id !== r.supervisorId).slice(0, 2).map((s) => s.name)]
    const rec: PhdRecord = { learnerId: r.learnerId, tenantId: r.tenantId, orcid: `0000-000${(r.learnerId.length % 9) + 1}-${String(1000 + r.learnerId.charCodeAt(r.learnerId.length - 1) * 7).slice(-4)}-${String(1000 + stage * 137).slice(-4)}`, meetings: [], reports: [], publications: [], examiners: [] }
    const halfYears = Math.max(1, stage)
    for (let i = 0; i < halfYears; i++) {
      const at = iso(now, -180 * (halfYears - i))
      rec.reports.push({ id: `rep-${r.learnerId}-${i}`, period: `H${(i % 2) + 1} ${new Date(at).getFullYear()}`, submittedAt: `${at}T10:00:00Z`, summary: ['Completed literature survey and gap analysis.', 'Built the experimental setup and baseline.', 'Ran main experiments; results exceed baseline.', 'Drafted thesis chapters 1–4.', 'Incorporated RAC feedback and finalised chapter 5.', 'Addressed examiner queries.'][Math.min(i, 5)], nextPlan: 'Continue as per the approved plan.', status: 'ACCEPTED', remarks: 'Satisfactory progress.' })
      rec.meetings.push({ id: `mt-${r.learnerId}-${i}`, type: i === 0 ? 'DRC' : 'RAC', date: iso(now, -180 * (halfYears - i) + 10), members, outcome: 'SATISFACTORY', minutes: i === 0 ? 'Synopsis and research plan approved.' : 'Progress reviewed; continue as planned.' })
    }
    for (let p = 0; p < r.publications; p++) {
      const [venue, indexed] = VENUES[(p + stage) % VENUES.length]
      rec.publications.push({ id: `pub-${r.learnerId}-${p}`, title: `${r.topic.split(' ').slice(0, 5).join(' ')} — ${['a systematic study', 'an empirical evaluation', 'new methods', 'a field study'][p % 4]}`, venue, year: now.getFullYear() - (r.publications - p - 1), doi: `10.1109/ACCESS.${now.getFullYear()}.${3100000 + p * 17 + stage}`, indexed, type: venue.startsWith('Proc') ? 'CONFERENCE' : 'JOURNAL', source: 'ORCID' })
    }
    if (stage >= ORDER.indexOf('PRE_SUBMISSION')) rec.meetings.push({ id: `mt-${r.learnerId}-pre`, type: 'PRE_SUBMISSION', date: iso(now, -60), members, outcome: 'SATISFACTORY', minutes: 'Pre-submission seminar delivered; thesis may be submitted.' })
    if (stage >= ORDER.indexOf('UNDER_REVIEW')) {
      rec.thesis = { title: r.topic, abstract: `This thesis investigates ${r.topic.toLowerCase()}. It proposes new methods, evaluates them on real datasets and discusses implications for practice.`, text: '', submittedAt: `${iso(now, -45)}T10:00:00Z`, similarity: 6, level: 0, matches: [], status: stage >= ORDER.indexOf('VIVA') ? 'VIVA_SCHEDULED' : 'UNDER_EVALUATION' }
      rec.examiners = [
        { id: `ex-${r.learnerId}-1`, name: 'Prof. Anjali Deshmukh', affiliation: 'IIT Bombay', type: 'EXTERNAL_INDIA', status: stage >= ORDER.indexOf('VIVA') ? 'REPORTED' : 'REPORTED', recommendation: 'MINOR', reportedAt: `${iso(now, -15)}T10:00:00Z` },
        { id: `ex-${r.learnerId}-2`, name: 'Prof. Martin Keller', affiliation: 'ETH Zürich', type: 'EXTERNAL_ABROAD', status: stage >= ORDER.indexOf('VIVA') ? 'REPORTED' : 'INVITED', ...(stage >= ORDER.indexOf('VIVA') ? { recommendation: 'ACCEPT' as const, reportedAt: `${iso(now, -10)}T10:00:00Z` } : {}) },
      ]
      if (stage >= ORDER.indexOf('VIVA')) rec.viva = { date: iso(now, 9), panel: [sup, 'Prof. Anjali Deshmukh', db.staff.find((s) => s.tenantId === r.tenantId && s.designation.includes('Chancellor'))?.name ?? 'Dean'], mode: 'HYBRID' }
    }
    // keep the milestone checklist in step with the lifecycle record
    r.milestones.forEach((m) => { if ((/pre-submission/i.test(m.label) && stage >= ORDER.indexOf('PRE_SUBMISSION')) || (/thesis submission/i.test(m.label) && rec.thesis)) m.done = true })
    db.phd.push(rec)
  }
}
