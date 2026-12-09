import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Download, FileSpreadsheet, GraduationCap, Loader2, Upload, Users, XCircle } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage, useAcademics } from '@/lib/queries'
import { readGrid, writeTemplate } from '@/lib/sheet'
import { useMe } from '@/lib/session'
import { cn, downloadFile } from '@/lib/utils'
import { Badge, Button, Card, PageHeader, Select, StatCard, useToast } from '@/components/ui'

type Kind = 'learners' | 'staff'
type Field = { key: string; header: string; required?: boolean; example: string; note?: string; aliases: string[] }
const FIELDS: Record<Kind, Field[]> = {
  learners: [
    { key: 'admissionNo', header: 'Admission No', example: 'GPS/2026/0901', note: 'leave blank to number automatically; an existing number updates that learner', aliases: ['admissionnumber', 'admno', 'enrollmentno', 'enrolmentno', 'studentid', 'srno', 'regno'] },
    { key: 'firstName', header: 'First Name', required: true, example: 'Aarav', aliases: ['name', 'studentname', 'givenname', 'fname'] },
    { key: 'lastName', header: 'Last Name', example: 'Sharma', aliases: ['surname', 'familyname', 'lname'] },
    { key: 'section', header: 'Class/Section', required: true, example: 'G3-A', note: 'must match a section name in Academics, e.g. G3-A or LKG-B', aliases: ['section', 'class', 'classsection', 'grade', 'batch', 'division'] },
    { key: 'dob', header: 'Date of Birth', required: true, example: '2018-06-14', note: 'YYYY-MM-DD or DD/MM/YYYY', aliases: ['dob', 'birthdate', 'dateofbirth'] },
    { key: 'gender', header: 'Gender', example: 'M', note: 'F, M or X (Girl/Boy also accepted)', aliases: ['sex'] },
    { key: 'guardianName', header: 'Parent Name', example: 'Priya Sharma', aliases: ['guardianname', 'fathername', 'mothername', 'parent'] },
    { key: 'guardianRelation', header: 'Relation', example: 'Mother', note: 'Mother, Father or Guardian', aliases: ['relationship'] },
    { key: 'guardianPhone', header: 'Parent Phone', example: '+91 98450 12345', note: 'used for SMS and WhatsApp alerts', aliases: ['phone', 'mobile', 'contactno', 'fatherphone', 'motherphone', 'guardianphone', 'parentmobile'] },
    { key: 'guardianEmail', header: 'Parent Email', example: 'priya@example.com', aliases: ['email', 'guardianemail'] },
    { key: 'apaarId', header: 'APAAR ID', example: '', note: '12 digits', aliases: ['apaar', 'apaarno'] },
    { key: 'bloodGroup', header: 'Blood Group', example: 'B+', aliases: ['blood'] },
    { key: 'address', header: 'Address', example: '12, 4th Cross, Jayanagar, Bengaluru', aliases: ['residentialaddress'] },
  ],
  staff: [
    { key: 'employeeNo', header: 'Employee No', example: '', note: 'leave blank to number automatically; an existing number or email updates that person', aliases: ['empno', 'employeeid', 'staffid'] },
    { key: 'name', header: 'Full Name', required: true, example: 'Meera Nair', aliases: ['name', 'staffname', 'teachername'] },
    { key: 'designation', header: 'Designation', required: true, example: 'TGT English', aliases: ['role', 'post', 'title'] },
    { key: 'department', header: 'Department', example: 'Languages', aliases: ['dept', 'subject'] },
    { key: 'qualification', header: 'Qualification', example: 'M.A., B.Ed.', aliases: ['qualifications', 'degree'] },
    { key: 'email', header: 'Email', example: 'meera.nair@school.example', aliases: ['emailid', 'mail'] },
    { key: 'phone', header: 'Phone', example: '+91 98860 22110', aliases: ['mobile', 'contactno'] },
    { key: 'joinedOn', header: 'Joining Date', example: '2024-06-01', note: 'YYYY-MM-DD or DD/MM/YYYY', aliases: ['doj', 'dateofjoining', 'joined'] },
  ],
}
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const guess = (kind: Kind, header: string) => { const n = norm(header.replace(/\*/g, '')); return FIELDS[kind].find((f) => norm(f.header) === n || f.key.toLowerCase() === n || f.aliases.includes(n))?.key ?? '' }
type Result = { created: number; updated: number; failed: number; results: { row: number; status: 'created' | 'updated' | 'failed'; message: string }[] }
const STEPS = ['Choose', 'Upload', 'Match columns', 'Check', 'Done']

/** Bring a school’s existing records in from Excel: download a template or use your own sheet, match columns, fix errors, import. */
export default function ImportPage() {
  const [params] = useSearchParams()
  const { tenant } = useMe()
  const qc = useQueryClient()
  const toast = useToast()
  const academics = useAcademics()
  const [kind, setKind] = useState<Kind>(params.get('type') === 'staff' ? 'staff' : 'learners')
  const [step, setStep] = useState(params.get('type') ? 1 : 0)
  const [file, setFile] = useState<{ name: string; header: string[]; rows: string[][] } | null>(null)
  const [map, setMap] = useState<string[]>([])
  const [check, setCheck] = useState<Result | null>(null)
  const [done, setDone] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const fields = FIELDS[kind]

  const rows = useMemo(() => (file?.rows ?? []).map((r) => Object.fromEntries(map.map((k, i) => [k, r[i]]).filter(([k, v]) => k && v))), [file, map])
  const missing = fields.filter((f) => f.required && !map.includes(f.key))
  const dupes = map.filter((k, i) => k && map.indexOf(k) !== i)

  const load = async (f: File) => {
    setBusy(true)
    try {
      const grid = await readGrid(f)
      // header = the first row that matches at least two known columns (lets people keep a title row above it)
      let h = grid.findIndex((r) => r.filter((c) => guess(kind, c)).length >= 2)
      if (h < 0) h = 0
      const header = grid[h]
      const body = grid.slice(h + 1).filter((r) => !r.every((c) => !c) && !/^e\.?g\.?/i.test(r[0] ?? ''))
      if (!body.length) throw new Error('The sheet has a header row but no data rows below it.')
      setFile({ name: f.name, header, rows: body })
      setMap(header.map((c) => guess(kind, c)))
      setStep(2)
    } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy(false) }
  }
  const run = useMutation({
    mutationFn: (dryRun: boolean) => api.post<Result>(`/import/${kind}`, { rows, dryRun }),
    onSuccess: (r, dryRun) => {
      if (dryRun) { setCheck(r); setStep(3) }
      else { setDone(r); setStep(4); void qc.invalidateQueries(); toast(`${r.created} added, ${r.updated} updated`, 'success') }
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const importValid = () => {
    if (!check) return
    const bad = new Set(check.results.filter((x) => x.status === 'failed').map((x) => x.row))
    const good = rows.filter((_, i) => !bad.has(i + 1))
    api.post<Result>(`/import/${kind}`, { rows: good, dryRun: false }).then((r) => { setDone(r); setStep(4); void qc.invalidateQueries(); toast(`${r.created} added, ${r.updated} updated`, 'success') }).catch((e) => toast(errorMessage(e), 'error'))
  }
  const errorReport = () => {
    if (!check || !file) return
    const fails = new Map(check.results.filter((x) => x.status === 'failed').map((x) => [x.row, x.message]))
    const esc = (v: string) => `"${(v ?? '').replace(/"/g, '""')}"`
    const lines = [[...file.header, 'Problem'].map(esc).join(','), ...file.rows.flatMap((r, i) => fails.has(i + 1) ? [[...r, fails.get(i + 1)!].map(esc).join(',')] : [])]
    downloadFile(`${kind}-rows-to-fix.csv`, lines.join('\r\n'), 'text/csv')
  }
  const reset = () => { setFile(null); setMap([]); setCheck(null); setDone(null); setStep(1) }
  const template = () => writeTemplate(`${kind === 'learners' ? 'students' : 'staff'}-import-template.xlsx`, kind === 'learners' ? 'Students' : 'Staff',
    fields.map((f) => ({ header: f.header, required: f.required, example: kind === 'learners' && f.key === 'section' ? (academics.data?.sections[0]?.name ?? f.example) : f.example, note: f.note })),
    ['One row per person. Columns marked * are required. You can keep your own column names; you will match them on the next screen.', 'Existing records are matched (admission no. for students, employee no. or email for staff) and updated; others are added.', 'Nothing is imported until you have checked the preview.'])

  return (
    <>
      <PageHeader title="Import from Excel" crumbs={[{ label: kind === 'learners' ? 'Learners' : 'Staff', to: kind === 'learners' ? '/learners' : '/staff' }, { label: 'Import' }]} description="Bring existing student or staff records in from a spreadsheet. Your file is read in the browser; only the matched rows are sent." />
      <ol className="mb-5 flex flex-wrap items-center gap-2 text-[13px]">
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-2">
            <span className={cn('flex size-6 items-center justify-center rounded-full text-xs font-semibold', i < step ? 'bg-success text-white' : i === step ? 'bg-brand text-brand-foreground' : 'bg-muted text-muted-foreground')}>{i < step ? <CheckCircle2 className="size-3.5" /> : i + 1}</span>
            <span className={cn(i === step ? 'font-semibold' : 'text-muted-foreground')}>{s}</span>
            {i < STEPS.length - 1 && <span className="h-px w-6 bg-border-strong" />}
          </li>))}
      </ol>

      {step === 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {([['learners', 'Students', 'Admission no., name, class, date of birth, parent contact, APAAR', <GraduationCap key="g" />], ['staff', 'Staff', 'Name, designation, department, qualification, contact, joining date', <Users key="u" />]] as const).map(([k, t, d, icon]) => (
            <button key={k} onClick={() => { setKind(k); setStep(1) }} className="text-start"><Card className="h-full p-5 transition hover:border-brand hover:shadow-pop"><span className="mb-3 flex size-10 items-center justify-center rounded-lg bg-brand-soft text-brand [&_svg]:size-5">{icon}</span><p className="text-base font-semibold">{t}</p><p className="mt-1 text-[13px] text-muted-foreground">{d}</p></Card></button>))}
        </div>
      )}

      {step === 1 && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Card className="p-6">
            <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void load(f) }} onClick={() => input.current?.click()}
              className="flex cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed border-border-strong px-6 py-14 text-center hover:border-brand hover:bg-brand-soft/40">
              {busy ? <Loader2 className="size-8 animate-spin text-brand" /> : <Upload className="size-8 text-muted-foreground" />}
              <p className="font-semibold">Drop your {kind === 'learners' ? 'student' : 'staff'} sheet here, or click to choose</p>
              <p className="text-[13px] text-muted-foreground">Excel (.xlsx) or CSV · up to 5,000 rows · your own column names are fine</p>
              <input ref={input} type="file" accept=".xlsx,.csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = '' }} />
            </div>
          </Card>
          <Card className="h-fit p-4">
            <p className="flex items-center gap-2 text-sm font-semibold"><FileSpreadsheet className="size-4 text-brand" />Starting from scratch?</p>
            <p className="mt-1 text-[13px] text-muted-foreground">Download the template with the right columns, an example row and instructions.</p>
            <Button variant="outline" className="mt-3 w-full" onClick={() => void template()}><Download />Download template</Button>
            <p className="mt-4 text-xs font-medium text-muted-foreground">Columns</p>
            <ul className="mt-1 space-y-0.5 text-xs">{fields.map((f) => <li key={f.key}>{f.header}{f.required && <span className="text-danger"> *</span>}</li>)}</ul>
            {kind === 'learners' && tenant?.country === 'IN' && <p className="mt-3 text-[11px] text-muted-foreground">Tip: a UDISE+ or previous-ERP export usually works as it is; you match the columns next.</p>}
            <Button variant="ghost" size="sm" className="mt-3" onClick={() => setStep(0)}><ArrowLeft />Back</Button>
          </Card>
        </div>
      )}

      {step === 2 && file && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
            <div className="min-w-0 flex-1"><p className="font-semibold">{file.name}</p><p className="text-xs text-muted-foreground">{file.rows.length} rows · {map.filter(Boolean).length} of {file.header.length} columns matched</p></div>
            {missing.length > 0 && <Badge variant="danger">Still needed: {missing.map((f) => f.header).join(', ')}</Badge>}
            {dupes.length > 0 && <Badge variant="warning">Two columns are matched to the same field</Badge>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-start font-medium">Column in your file</th><th className="px-4 py-2 text-start font-medium">Sample values</th><th className="px-4 py-2 text-start font-medium">Goes into</th></tr></thead>
              <tbody className="divide-y divide-border">{file.header.map((h, i) => (
                <tr key={i}>
                  <td className="px-4 py-2 font-medium">{h || <span className="text-muted-foreground">(no heading)</span>}</td>
                  <td className="max-w-64 truncate px-4 py-2 text-muted-foreground">{file.rows.slice(0, 3).map((r) => r[i]).filter(Boolean).join(' · ') || '—'}</td>
                  <td className="px-4 py-2"><Select aria-label={`Field for ${h}`} className={cn('w-56', !map[i] && 'text-muted-foreground')} value={map[i] ?? ''} onChange={(e) => setMap((m) => m.map((x, j) => (j === i ? e.target.value : x)))}>
                    <option value="">Don’t import</option>
                    {fields.map((f) => <option key={f.key} value={f.key}>{f.header}{f.required ? ' *' : ''}</option>)}
                  </Select></td>
                </tr>))}</tbody>
            </table>
          </div>
          <div className="flex items-center gap-2 border-t border-border p-4">
            <Button variant="ghost" onClick={reset}><ArrowLeft />Choose another file</Button>
            <Button className="ms-auto" disabled={missing.length > 0 || dupes.length > 0} loading={run.isPending} onClick={() => run.mutate(true)}>Check {file.rows.length} rows<ArrowRight /></Button>
          </div>
        </Card>
      )}

      {step === 3 && check && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Rows checked" value={check.results.length} icon={<FileSpreadsheet />} />
            <StatCard label="New records" value={check.created} icon={<CheckCircle2 />} tone="success" hint="will be added" />
            <StatCard label="Updates" value={check.updated} icon={<ArrowRight />} tone="info" hint="existing records matched" />
            <StatCard label="Rows with problems" value={check.failed} icon={<AlertTriangle />} tone={check.failed ? 'danger' : 'success'} hint={check.failed ? 'skipped unless fixed' : 'nothing to fix'} />
          </div>
          <Card className="overflow-hidden">
            <div className="max-h-[28rem] overflow-y-auto">
              <table className="w-full text-[13px]">
                <thead className="sticky top-0 bg-muted text-xs text-muted-foreground"><tr><th className="w-16 px-4 py-2 text-start font-medium">Row</th><th className="w-28 px-2 py-2 text-start font-medium">Result</th><th className="px-4 py-2 text-start font-medium">Details</th></tr></thead>
                <tbody className="divide-y divide-border">{[...check.results].sort((a, b) => Number(b.status === 'failed') - Number(a.status === 'failed') || a.row - b.row).slice(0, 500).map((x) => (
                  <tr key={x.row} className={cn(x.status === 'failed' && 'bg-danger/5')}>
                    <td className="px-4 py-2 tabular-nums text-muted-foreground">{x.row}</td>
                    <td className="px-2 py-2">{x.status === 'failed' ? <Badge variant="danger"><XCircle className="size-3" />Problem</Badge> : x.status === 'updated' ? <Badge variant="info">Update</Badge> : <Badge variant="success">New</Badge>}</td>
                    <td className={cn('px-4 py-2', x.status === 'failed' && 'text-danger')}>{x.message}</td>
                  </tr>))}</tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-border p-4">
              <Button variant="ghost" onClick={() => setStep(2)}><ArrowLeft />Back to columns</Button>
              {check.failed > 0 && <Button variant="outline" onClick={errorReport}><Download />Download rows to fix</Button>}
              <Button className="ms-auto" disabled={!check.created && !check.updated} onClick={importValid}>{check.failed ? `Import ${check.created + check.updated} good rows, skip ${check.failed}` : `Import ${check.created + check.updated} rows`}</Button>
            </div>
          </Card>
        </>
      )}

      {step === 4 && done && (
        <Card className="mx-auto max-w-lg p-8 text-center">
          <CheckCircle2 className="mx-auto size-12 text-success" />
          <p className="mt-3 text-lg font-semibold">Import complete</p>
          <p className="mt-1 text-sm text-muted-foreground">{done.created} added · {done.updated} updated{done.failed ? ` · ${done.failed} skipped` : ''}. The change is recorded in the audit log.</p>
          <div className="mt-5 flex justify-center gap-2"><Button variant="outline" onClick={reset}>Import another file</Button><Link to={kind === 'learners' ? '/learners' : '/staff'}><Button>Open {kind === 'learners' ? 'learners' : 'staff'}</Button></Link></div>
        </Card>
      )}
    </>
  )
}
