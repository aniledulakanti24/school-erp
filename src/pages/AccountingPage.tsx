import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Download, FileCode2, FileSpreadsheet } from 'lucide-react'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/queries'
import { useFormat } from '@/lib/session'
import { cn, downloadFile } from '@/lib/utils'
import { Button, Card, CardContent, CardHeader, CardTitle, Field, Input, PageHeader, useToast } from '@/components/ui'

type Exported = { filename: string; mime: string; content: string; count: number; total: number }
const FORMATS = [
  { id: 'tally', name: 'Tally Prime / ERP 9', hint: 'XML receipt vouchers — Gateway of Tally → Import → Vouchers', icon: <FileCode2 /> },
  { id: 'xero', name: 'Xero', hint: 'Bank statement CSV — Accounting → Bank accounts → Import a statement', icon: <FileSpreadsheet /> },
  { id: 'quickbooks', name: 'QuickBooks Online', hint: 'Bank deposits CSV (Date, Description, Credit, Debit)', icon: <FileSpreadsheet /> },
  { id: 'csv', name: 'Generic CSV', hint: 'Receipts with invoice, learner, fee head and balance — for Zoho Books, SAP or Excel', icon: <FileSpreadsheet /> },
]

/** Export fee receipts to the institution's accounting package. */
export default function AccountingPage() {
  const f = useFormat()
  const toast = useToast()
  const today = new Date().toISOString().slice(0, 10)
  const [from, setFrom] = useState(`${new Date().getFullYear()}-04-01` <= today ? `${new Date().getFullYear()}-04-01` : `${new Date().getFullYear() - 1}-04-01`)
  const [to, setTo] = useState(today)
  const [format, setFormat] = useState('tally')
  const [last, setLast] = useState<Exported | null>(null)
  const run = useMutation({
    mutationFn: () => api.get<Exported>(`/accounting/export?format=${format}&from=${from}&to=${to}`),
    onSuccess: (r) => { setLast(r); if (!r.count) toast('No receipts in that period', 'error'); else downloadFile(r.filename, r.content, r.mime) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  return (
    <>
      <PageHeader title="Accounting export" description="Post fee receipts to your books without re-typing — every export is recorded in the audit log" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid gap-3 sm:grid-cols-2">
          {FORMATS.map((x) => (
            <button key={x.id} onClick={() => setFormat(x.id)} className={cn('cursor-pointer rounded-xl border p-4 text-start transition [&>svg]:size-5', format === x.id ? 'border-brand bg-brand-soft' : 'border-border bg-card hover:bg-muted')} aria-pressed={format === x.id}>
              {x.icon}<p className="mt-2 font-semibold">{x.name}</p><p className="text-xs text-muted-foreground">{x.hint}</p>
            </button>
          ))}
        </div>
        <Card className="self-start">
          <CardHeader><CardTitle className="text-base">Period</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Field label="From">{(id) => <Input id={id} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
            <Field label="To">{(id) => <Input id={id} type="date" value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
            <Button className="w-full" loading={run.isPending} onClick={() => run.mutate()}><Download />Export</Button>
            {last && <p className="text-sm text-muted-foreground">{last.count} receipts · {f.money(last.total)} · {last.filename}</p>}
          </CardContent>
        </Card>
      </div>
      {last && last.count > 0 && (
        <Card className="mt-4">
          <CardHeader><CardTitle className="text-base">Preview</CardTitle></CardHeader>
          <CardContent><pre className="max-h-80 overflow-auto rounded-lg bg-muted p-3 text-xs">{last.content.slice(0, 3000)}{last.content.length > 3000 ? '\n…' : ''}</pre></CardContent>
        </Card>
      )}
    </>
  )
}
