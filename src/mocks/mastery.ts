// Topic mastery engine. Real question-wise marks (QuestionMarks) are used when a teacher has entered them;
// otherwise a test's subject total is split across the topics that test covered, with a stable per-child
// strength/weakness pattern, so topic results always add up to the marks on the report card.
import type { Db } from './seed'
import type { Assessment, Learner } from '@/types'
import { coverage, masteryBand, tipsFor, topicsFor, type Topic } from '@/lib/topics'

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return (h >>> 0) / 4294967295 }
const clamp = (x: number) => Math.max(0, Math.min(100, x))
const r1 = (x: number) => Math.round(x * 10) / 10

export type Obs = { assessmentId: string; name: string; date: string; topics: Record<string, { got: number; max: number }>; got: number; max: number; estimated: boolean }

export function subjectsOf(db: Db, l: Learner) {
  const ids = [...new Set(db.slots.filter((s) => s.sectionId === l.sectionId).map((s) => s.courseId))]
  return ids.map((id) => db.courses.find((c) => c.id === id)!).filter(Boolean)
}
/** The school’s own topic list for the course if it has one, otherwise the built-in list for the subject and stage. */
export const topicsOf = (db: Db, l: Learner, courseId: string): Topic[] => {
  const own = db.topicSets.find((s) => s.courseId === courseId)
  return own?.topics.length ? own.topics.map((t, i) => ({ ...t, order: i })) : topicsFor(courseId, db.courses.find((c) => c.id === courseId)?.name ?? '', l.level)
}

/** Published or partly entered tests for this tenant, oldest first, with the index of each within its kind. */
export function testsOf(db: Db, tenantId: string) {
  const list = db.assessments.filter((a) => a.tenantId === tenantId && a.status !== 'SCHEDULED').sort((a, b) => a.startDate.localeCompare(b.startDate))
  const seen: Record<string, number> = {}
  return list.map((a) => ({ a, nth: (seen[a.kind] = (seen[a.kind] ?? -1) + 1) }))
}
export function coveredTopics(topics: Topic[], a: Assessment, nth: number) {
  const [from, to] = coverage(a.kind, nth)
  const lo = Math.floor(from * topics.length); const hi = Math.max(lo + 2, Math.ceil(to * topics.length))
  return topics.slice(lo, Math.min(topics.length, hi))
}

/** One child, one subject: topic-level results for every test that has marks. */
export function observations(db: Db, l: Learner, courseId: string): Obs[] {
  const topics = topicsOf(db, l, courseId)
  const out: Obs[] = []
  for (const { a, nth } of testsOf(db, l.tenantId)) {
    const key = `${a.id}|${l.sectionId}|${courseId}`
    const qm = db.questionMarks.find((x) => x.id === key)
    const row = qm?.marks[l.id]
    if (qm && row && row.some((x) => x !== null)) {
      const t: Obs['topics'] = {}
      qm.questions.forEach((q, i) => { const v = row[i]; if (v === null || v === undefined) return; (t[q.topicId] ??= { got: 0, max: 0 }); t[q.topicId].got += v; t[q.topicId].max += q.max })
      const got = Object.values(t).reduce((s, x) => s + x.got, 0); const max = Object.values(t).reduce((s, x) => s + x.max, 0)
      out.push({ assessmentId: a.id, name: a.name, date: a.startDate, topics: t, got, max, estimated: false })
      continue
    }
    const m = db.marks.find((x) => x.id === key)?.marks[l.id]
    if (m === undefined || m === null) continue
    const pct = (m / a.maxMarks) * 100
    const cov = coveredTopics(topics, a, nth)
    // child-specific strength or weakness + a class-wide difficulty for the topic + small test-to-test noise
    const off = cov.map((tp) => (hash(`${l.id}|${tp.id}`) - 0.55) * 40 + (hash(`${l.sectionId}|${tp.id}`) - 0.5) * 30 + (hash(`${l.id}|${tp.id}|${a.id}`) - 0.5) * 12)
    const mean = off.reduce((s, x) => s + x, 0) / off.length
    const each = a.maxMarks / cov.length
    const t: Obs['topics'] = {}
    cov.forEach((tp, i) => { t[tp.id] = { got: Math.round((clamp(pct + off[i] - mean) / 100) * each * 2) / 2, max: r1(each) } })
    out.push({ assessmentId: a.id, name: a.name, date: a.startDate, topics: t, got: m, max: a.maxMarks, estimated: true })
  }
  return out
}

export type TopicMastery = { id: string; name: string; order: number; pct: number | null; last: number | null; prev: number | null; tests: number; practice: number; band: ReturnType<typeof masteryBand>; estimated: boolean }
/** Mastery per topic: weighted by each test's weight (recent tests count more), plus completed practice sets. */
export function topicMastery(db: Db, l: Learner, courseId: string, obs = observations(db, l, courseId)): TopicMastery[] {
  const weight = (id: string) => db.assessments.find((a) => a.id === id)?.weight ?? 10
  return topicsOf(db, l, courseId).map((tp) => {
    const pts = obs.filter((o) => o.topics[tp.id]).map((o) => ({ est: o.estimated, p: Math.min(100, (o.topics[tp.id].got / Math.max(0.01, o.topics[tp.id].max)) * 100), w: weight(o.assessmentId), date: o.date }))
    const prac = db.practice.filter((p) => p.learnerId === l.id && p.topicId === tp.id && p.score !== undefined && !p.mixed).map((p) => ({ p: (p.score! / p.questions.length) * 100, w: 6, date: p.doneAt!.slice(0, 10) }))
    const all = [...pts, ...prac].sort((a, b) => a.date.localeCompare(b.date))
    const w = all.reduce((s, x) => s + x.w, 0)
    const pct = all.length ? r1(all.reduce((s, x) => s + x.p * x.w, 0) / w) : null
    return { id: tp.id, name: tp.name, order: tp.order, pct, last: all.length ? r1(all.at(-1)!.p) : null, prev: all.length > 1 ? r1(all.at(-2)!.p) : null, tests: pts.length, practice: prac.length, band: masteryBand(pct), estimated: pct !== null && !prac.length && pts.every((x) => x.est) }
  })
}

export function subjectSummary(db: Db, l: Learner) {
  return subjectsOf(db, l).map((c) => {
    const obs = observations(db, l, c.id)
    const topics = topicMastery(db, l, c.id, obs)
    const series = obs.map((o) => ({ assessmentId: o.assessmentId, name: o.name, date: o.date, pct: r1((o.got / o.max) * 100) }))
    const w = obs.reduce((s, o) => s + (db.assessments.find((a) => a.id === o.assessmentId)?.weight ?? 10), 0)
    const pct = obs.length ? r1(obs.reduce((s, o) => s + (o.got / o.max) * 100 * (db.assessments.find((a) => a.id === o.assessmentId)?.weight ?? 10), 0) / w) : null
    return { courseId: c.id, name: c.name, pct, series, topics, estimated: obs.length > 0 && obs.every((o) => o.estimated) }
  }).filter((s) => s.topics.length && s.series.length)
}

/** Class averages per topic for a section (cached per request by the caller when needed). */
export function classTopicAverages(db: Db, sectionId: string, courseId: string) {
  const peers = db.learners.filter((x) => x.sectionId === sectionId && x.status === 'ACTIVE')
  const sums: Record<string, { s: number; n: number }> = {}
  const subj: { s: number; n: number } = { s: 0, n: 0 }
  for (const p of peers) {
    for (const t of topicMastery(db, p, courseId)) if (t.pct !== null) { (sums[t.id] ??= { s: 0, n: 0 }); sums[t.id].s += t.pct; sums[t.id].n++ }
    const obs = observations(db, p, courseId)
    if (obs.length) { subj.s += obs.reduce((s, o) => s + (o.got / o.max) * 100, 0) / obs.length; subj.n++ }
  }
  return { topics: Object.fromEntries(Object.entries(sums).map(([k, v]) => [k, r1(v.s / v.n)])), subject: subj.n ? r1(subj.s / subj.n) : null }
}

export function insights(db: Db, l: Learner) {
  const subjects = subjectSummary(db, l).map((s) => { const avg = classTopicAverages(db, l.sectionId, s.courseId); return { ...s, classAvg: avg.subject, topics: s.topics.map((t) => ({ ...t, classAvg: avg.topics[t.id] ?? null })) } })
  const all = subjects.flatMap((s) => s.topics.filter((t) => t.pct !== null).map((t) => ({ ...t, courseId: s.courseId, subject: s.name })))
  // focus = low mastery, weighted by how far below the class it is
  const focus = [...all].filter((t) => t.pct! < 65).sort((a, b) => (a.pct! - (a.classAvg ?? a.pct!) * 0.5) - (b.pct! - (b.classAvg ?? b.pct!) * 0.5)).filter((t, i, arr) => arr.slice(0, i).filter((x) => x.courseId === t.courseId).length < 2).slice(0, 3).map((t) => ({
    courseId: t.courseId, subject: t.subject, topicId: t.id, topic: t.name, pct: t.pct, classAvg: t.classAvg, last: t.last, prev: t.prev,
    evidence: `${Math.round(t.pct!)}% across ${t.tests} test${t.tests === 1 ? '' : 's'}${t.classAvg !== null ? ` · class average ${Math.round(t.classAvg)}%` : ''}${t.prev !== null && t.last !== null && t.last < t.prev - 5 ? ` · dropped from ${Math.round(t.prev)}% to ${Math.round(t.last)}%` : ''}`,
    tips: tipsFor(t.subject, t.name),
  }))
  const strengths = [...all].filter((t) => t.pct! >= 75).sort((a, b) => b.pct! - a.pct!).slice(0, 3).map((t) => ({ courseId: t.courseId, subject: t.subject, topic: t.name, pct: t.pct, classAvg: t.classAvg }))
  const warnings: { kind: 'subject' | 'topic'; subject: string; courseId: string; text: string }[] = []
  for (const s of subjects) {
    const [p, q] = s.series.slice(-2)
    if (p && q && q.pct <= p.pct - 10) warnings.push({ kind: 'subject', subject: s.name, courseId: s.courseId, text: `${s.name} dropped ${Math.round(p.pct - q.pct)} points: ${Math.round(p.pct)}% in ${p.name} → ${Math.round(q.pct)}% in ${q.name}` })
    for (const t of s.topics) if (t.prev !== null && t.last !== null && t.last <= t.prev - 18 && t.last < 60) warnings.push({ kind: 'topic', subject: s.name, courseId: s.courseId, text: `${t.name} (${s.name}) fell from ${Math.round(t.prev)}% to ${Math.round(t.last)}%` })
  }
  return { subjects, focus, strengths, warnings: warnings.slice(0, 5) }
}

/** Cheap check used by notifications: subjects whose latest test is 10+ points below the one before. */
export function subjectDrops(db: Db, l: Learner) {
  return subjectSummary(db, l).flatMap((s) => { const [p, q] = s.series.slice(-2); return p && q && q.pct <= p.pct - 10 ? [{ subject: s.name, from: p.pct, to: q.pct, test: q.name }] : [] })
}
