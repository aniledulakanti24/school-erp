// Printable report card layouts. Pure functions: data in, a complete HTML document out (opened in a new window to print).
import type { CoGrade, ReportCardDesign } from '@/types'

export type Subject = { parts?: Record<string, number | null>; course: string; code: string; pt: number | null; ptAbsent: boolean; notebook: number | null; enrichment: number | null; exam: number | null; examAbsent: boolean; total: number | null; grade: string | null }
export type CardData = {
  learnerId: string; name: string; admissionNo: string; rollNo: number; dob: string; section: string; apaarId: string | null; mother: string; father: string; photo?: string | null
  subjects: Subject[]; total: number | null; max: number; pct: number | null; grade: string | null; complete: boolean
  coScholastic: { work: CoGrade; art: CoGrade; health: CoGrade; discipline: CoGrade } | null; remark: string; attendance: { present: number; total: number }
  result: string | null; assessments: { pt: string | null; exam: string | null }; classTeacher: string; rank: number | null
  columns?: { key: string; label: string; max: number }[]; scheme?: string; primary?: boolean
  hpc?: { subjects: { course: string; level: string | null; canDo: string[]; workingOn: string[] }[]; activities: { name: string; level: string; note: string }[]; goals: { title: string; progress: number }[] } | null
}
export type Header = { name: string; city: string; board: string; session: string; logo?: string; motto?: string; brandColor?: string; gradeScale?: string }

export const DEFAULT_DESIGN: ReportCardDesign = { template: 'classic', showRank: true, showAttendance: true, showCoScholastic: true, showGradingScale: true, showPhoto: false, principalName: '', footerNote: '' }
export const CO: { key: 'work' | 'art' | 'health' | 'discipline'; label: string }[] = [{ key: 'work', label: 'Work education' }, { key: 'art', label: 'Art education' }, { key: 'health', label: 'Health & physical education' }, { key: 'discipline', label: 'Discipline' }]

const esc = (s: string | number | null | undefined) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const n = (x: number | null, absent?: boolean) => (absent ? 'AB' : x === null ? '—' : String(x))
const safeColor = (c?: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : '#16a34a')
const safeImg = (u?: string | null) => (u && /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(u) ? u : '')

const BASE = `*{box-sizing:border-box}body{font-family:system-ui,'Segoe UI',sans-serif;color:#111;margin:0}table{width:100%;border-collapse:collapse}th,td{padding:4px 5px;text-align:center}td.l,th.l{text-align:left}@page{size:A4;margin:0}`
const CSS: Record<ReportCardDesign['template'], string> = {
  classic: `.pg{page-break-after:always;padding:14mm 12mm}.hd{display:flex;align-items:center;gap:12px;border-bottom:2px solid #111;padding-bottom:6px}.hd img{width:58px;height:58px;object-fit:contain}.hd .t{flex:1;text-align:center}.hd h1{margin:0;font-size:20px}.hd p{margin:2px 0;font-size:11px}.tt{text-align:center;font-weight:700;margin:8px 0;font-size:13px;letter-spacing:.5px}.info{display:grid;grid-template-columns:1fr 1fr;gap:2px 16px;font-size:11.5px;margin-bottom:8px}.who{display:flex;gap:12px}.who .info{flex:1}.ph{width:72px;height:90px;object-fit:cover;border:1px solid #444}table{font-size:11.5px;margin-top:6px}th,td{border:1px solid #444}th{background:#eee}.two{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px}.sg{display:flex;justify-content:space-between;align-items:flex-end;margin-top:30px;font-size:11.5px;text-align:center}.sg img{height:36px;display:block;margin:0 auto 2px}.sm{font-size:10.5px;color:#333;margin-top:6px}.ft{font-size:10px;color:#555;text-align:center;margin-top:10px}`,
  modern: `.pg{page-break-after:always;padding:0 0 12mm}.hd{display:flex;align-items:center;gap:14px;background:var(--b);color:#fff;padding:12mm 12mm 8mm}.hd img{width:60px;height:60px;object-fit:contain;background:#fff;border-radius:12px;padding:4px}.hd .t{flex:1}.hd h1{margin:0;font-size:22px}.hd p{margin:2px 0;font-size:11px;opacity:.9}.tt{margin:8mm 12mm 0;font-weight:700;font-size:12px;letter-spacing:1px;color:var(--b)}.body{padding:0 12mm}.who{display:flex;gap:12px;margin-top:4px}.info{flex:1;display:grid;grid-template-columns:1fr 1fr;gap:3px 16px;font-size:11.5px}.ph{width:72px;height:90px;object-fit:cover;border-radius:8px}.kpi{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:10px 0}.kpi div{border:1px solid #e5e7eb;border-radius:10px;padding:8px 10px}.kpi b{display:block;font-size:18px}.kpi span{font-size:10px;color:#555;text-transform:uppercase;letter-spacing:.4px}table{font-size:11.5px;margin-top:6px;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;border-collapse:separate;border-spacing:0}th{background:var(--b);color:#fff;font-weight:600}td{border-top:1px solid #eef0f2}tr:nth-child(even) td{background:#fafafa}.two{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}.sg{display:flex;justify-content:space-between;align-items:flex-end;margin-top:28px;font-size:11.5px;text-align:center}.sg img{height:36px;display:block;margin:0 auto 2px}.sg span{border-top:1px solid #999;padding-top:3px;min-width:120px}.sm{font-size:10px;color:#555;margin-top:8px}.ft{font-size:10px;color:#555;text-align:center;margin-top:8px}`,
  compact: `.pg{height:148mm;overflow:hidden;padding:7mm 10mm;border-bottom:1px dashed #999}.pg:nth-child(2n){page-break-after:always;border-bottom:0}.hd{display:flex;align-items:center;gap:8px;border-bottom:1.5px solid #111;padding-bottom:3px}.hd img{width:36px;height:36px;object-fit:contain}.hd .t{flex:1}.hd h1{margin:0;font-size:15px}.hd p{margin:0;font-size:9.5px}.tt{font-weight:700;margin:4px 0;font-size:10.5px}.who{display:flex;gap:8px}.info{flex:1;display:grid;grid-template-columns:repeat(3,1fr);gap:1px 10px;font-size:10px;margin-bottom:3px}.ph{width:46px;height:58px;object-fit:cover;border:1px solid #444}table{font-size:10px;margin-top:3px}th,td{border:1px solid #555;padding:2px 3px}th{background:#eee}.two{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px}.sg{display:flex;justify-content:space-between;align-items:flex-end;margin-top:12px;font-size:10px;text-align:center}.sg img{height:24px;display:block;margin:0 auto}.sm,.ft{font-size:9px;color:#444;margin-top:3px}`,
}

function card(c: CardData, d: { header: Header; term: 1 | 2 }, s: ReportCardDesign) {
  const h = d.header
  const logo = safeImg(h.logo)
  const sign = safeImg(s.principalSign)
  const photo = s.showPhoto ? safeImg(c.photo) : ''
  const modern = s.template === 'modern'
  const cols = c.columns ?? [{ key: 'pt', label: 'Periodic test', max: 10 }, { key: 'notebook', label: 'Notebook', max: 5 }, { key: 'enrichment', label: 'Sub. enrichment', max: 5 }, { key: 'exam', label: 'Exam', max: 80 }]
  const cell = (x: Subject, k: string) => { const v = x.parts ? x.parts[k] : (x as unknown as Record<string, number | null>)[k]; const ab = (k === 'pt' && x.ptAbsent) || ((k === 'exam' || k === 'sa') && x.examAbsent); return esc(n(v ?? null, ab)) }
  const rows = c.subjects.map((x) => `<tr><td class="l">${esc(x.course)}</td>${cols.map((k) => `<td>${cell(x, k.key)}</td>`).join('')}<td><b>${esc(n(x.total))}</b></td><td>${esc(x.grade ?? '—')}</td></tr>`).join('')
  const co = CO.map((x) => `<tr><td class="l">${x.label}</td><td>${esc(c.coScholastic?.[x.key] ?? '—')}</td></tr>`).join('')
  const summary = [
    s.showAttendance ? `<tr><td class="l">Attendance</td><td>${c.attendance.present} / ${c.attendance.total}</td></tr>` : '',
    s.showRank && c.rank ? `<tr><td class="l">Rank in class</td><td>${c.rank}</td></tr>` : '',
    c.result ? `<tr><td class="l">Result</td><td>${esc(c.result)}</td></tr>` : '',
    `<tr><td class="l" colspan="2">Remarks: ${esc(c.remark || '—')}</td></tr>`,
  ].join('')
  const kpi = modern ? `<div class="kpi"><div><span>Overall</span><b>${esc(c.pct ?? '—')}${c.pct !== null ? '%' : ''}</b></div><div><span>Grade</span><b>${esc(c.grade ?? '—')}</b></div>${s.showRank ? `<div><span>Rank</span><b>${esc(c.rank ?? '—')}</b></div>` : '<div><span>Subjects</span><b>' + c.subjects.length + '</b></div>'}${s.showAttendance ? `<div><span>Attendance</span><b>${c.attendance.total ? Math.round((c.attendance.present / c.attendance.total) * 100) : '—'}%</b></div>` : '<div><span>Term</span><b>' + d.term + '</b></div>'}</div>` : ''
  return `<div class="pg"><div class="hd">${logo ? `<img src="${logo}" alt="">` : ''}<div class="t"><h1>${esc(h.name)}</h1><p>${esc(h.city)}${h.board ? ` · ${esc(h.board)}` : ''}</p>${h.motto ? `<p><i>${esc(h.motto)}</i></p>` : ''}</div>${logo && !modern && s.template !== 'compact' ? '<div style="width:58px"></div>' : ''}</div>
<div class="tt">REPORT CARD · TERM ${d.term} · SESSION ${esc(h.session)}</div><div class="body">
<div class="who"><div class="info"><span>Student: <b>${esc(c.name)}</b></span><span>Class / Roll: <b>${esc(c.section)} / ${c.rollNo}</b></span><span>Admission no.: ${esc(c.admissionNo)}</span><span>Date of birth: ${esc(new Date(c.dob).toLocaleDateString('en-IN'))}</span><span>Mother: ${esc(c.mother)}</span><span>Father: ${esc(c.father)}</span>${c.apaarId ? `<span>APAAR ID: ${esc(c.apaarId)}</span>` : ''}</div>${photo ? `<img class="ph" src="${photo}" alt="">` : ''}</div>
${kpi}<table><tr><th class="l">Scholastic areas</th>${cols.map((k) => `<th>${esc(k.key === 'exam' || k.key === 'sa' ? `${k.label} · ${d.term === 1 ? 'half-yearly' : 'annual'}` : k.label)} (${k.max})</th>`).join('')}<th>Marks (100)</th><th>Grade</th></tr>${rows}<tr><th class="l">Overall</th><th colspan="${cols.length}"></th><th>${esc(c.total ?? '—')}${c.total !== null ? ` / ${c.max}` : ''} (${esc(c.pct ?? '—')}%)</th><th>${esc(c.grade ?? '—')}</th></tr></table>
<div class="two">${s.showCoScholastic ? `<table><tr><th class="l">Co-scholastic areas</th><th>Grade</th></tr>${co}</table>` : '<div></div>'}<table><tr><th class="l" colspan="2">Summary</th></tr>${summary}</table></div>
${s.showGradingScale && h.gradeScale !== '' ? `<p class="sm">Grading scale: ${esc(h.gradeScale ?? 'A1 91–100 · A2 81–90 · B1 71–80 · B2 61–70 · C1 51–60 · C2 41–50 · D 33–40 · E 32 and below')}. Co-scholastic: A outstanding · B very good · C fair.</p>` : ''}
<div class="sg"><span>${esc(c.classTeacher)}<br>Class teacher</span><span><br>Parent / guardian</span><span>${sign ? `<img src="${sign}" alt="">` : ''}${esc(s.principalName)}<br>Principal</span></div>
${s.footerNote ? `<p class="ft">${esc(s.footerNote)}</p>` : ''}</div></div>`
}

/** Holistic progress card (NEP 2020) for nursery–Grade 5: what the child can do, what they are working on, activities, goals. No marks or ranks. */
function hpcCard(c: CardData, d: { header: Header; term: 1 | 2 }, s: ReportCardDesign) {
  const h = d.header; const logo = safeImg(h.logo); const sign = safeImg(s.principalSign); const photo = s.showPhoto ? safeImg(c.photo) : ''
  const LV = ['Beginning', 'Progressing', 'Proficient', 'Advanced']
  const dots = (lv: string | null) => LV.map((_, i) => `<span class="dot${lv && LV.indexOf(lv) >= i ? ' on' : ''}"></span>`).join('')
  const subj = (c.hpc?.subjects ?? []).map((x) => `<tr><td class="l"><b>${esc(x.course)}</b></td><td>${dots(x.level)}<div class="lv">${esc(x.level ?? '—')}</div></td><td class="l">${x.canDo.map(esc).join(', ') || '—'}</td><td class="l">${x.workingOn.map(esc).join(', ') || '—'}</td></tr>`).join('')
  const acts = (c.hpc?.activities ?? []).map((a) => `<li><b>${esc(a.name)}</b> — ${esc(a.level.toLowerCase())}${a.note ? `: ${esc(a.note)}` : ''}</li>`).join('') || '<li>No activity yet</li>'
  const goals = (c.hpc?.goals ?? []).map((g) => `<li>${esc(g.title)} — ${g.progress}%</li>`).join('') || '<li>Goals are set at the parent–teacher meeting.</li>'
  return `<div class="pg hpc"><div class="hd">${logo ? `<img src="${logo}" alt="">` : ''}<div class="t"><h1>${esc(h.name)}</h1><p>${esc(h.city)}${h.motto ? ` · <i>${esc(h.motto)}</i>` : ''}</p></div></div>
<div class="tt">HOLISTIC PROGRESS CARD · TERM ${d.term} · SESSION ${esc(h.session)}</div><div class="body">
<div class="who"><div class="info"><span>Child: <b>${esc(c.name)}</b></span><span>Class / Roll: <b>${esc(c.section)} / ${c.rollNo}</b></span><span>Date of birth: ${esc(new Date(c.dob).toLocaleDateString('en-IN'))}</span>${s.showAttendance ? `<span>Attendance: ${c.attendance.present} of ${c.attendance.total} days</span>` : ''}</div>${photo ? `<img class="ph" src="${photo}" alt="">` : ''}</div>
<table><tr><th class="l">Learning area</th><th>Level</th><th class="l">Can do well</th><th class="l">Working on</th></tr>${subj}</table>
<div class="two"><div class="box"><b>Activities and talents</b><ul>${acts}</ul></div><div class="box"><b>Goals</b><ul>${goals}</ul></div></div>
<div class="box" style="margin-top:8px"><b>Teacher’s note</b><p>${esc(c.remark || 'A happy, curious learner. Keep reading together at home.')}</p></div>
<div class="box" style="margin-top:8px;min-height:22mm"><b>Parent’s note</b></div>
<p class="sm">Levels: Beginning · Progressing · Proficient · Advanced. Based on everyday class work, tests, practice and activities — not a ranking.</p>
<div class="sg"><span>${esc(c.classTeacher)}<br>Class teacher</span><span><br>Parent / guardian</span><span>${sign ? `<img src="${sign}" alt="">` : ''}${esc(s.principalName)}<br>Principal</span></div></div></div>`
}
const HPC_CSS = `.hpc .dot{display:inline-block;width:9px;height:9px;border-radius:50%;border:1px solid #888;margin:0 1.5px}.hpc .dot.on{background:var(--b);border-color:var(--b)}.hpc .lv{font-size:10px;color:#444}.hpc .box{border:1px solid #ccc;border-radius:8px;padding:6px 8px;font-size:11.5px}.hpc .box ul{margin:4px 0 0;padding-left:16px}.hpc .box p{margin:4px 0 0}`

export function reportCardsDocument(list: CardData[], d: { header: Header; term: 1 | 2 }, design: ReportCardDesign, autoPrint = true) {
  const s = { ...DEFAULT_DESIGN, ...design }
  const one = (c: CardData) => (s.primaryHpc && c.primary && c.hpc ? hpcCard(c, d, s) : card(c, d, s))
  return `<!doctype html><html><head><meta charset="utf-8"><title>Report cards ${esc(list[0]?.section)} Term ${d.term}</title><style>:root{--b:${safeColor(d.header.brandColor)}}${BASE}${CSS[s.template === 'compact' && s.primaryHpc && list[0]?.primary ? 'classic' : s.template]}${HPC_CSS}</style></head><body>${list.map(one).join('')}${autoPrint ? '<script>onload=()=>print()</script>' : ''}</body></html>`
}
