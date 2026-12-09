import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowLeft, CheckCircle2, Download, FileUp, Upload } from 'lucide-react'
import { api } from '@/lib/api'
import { fromBook, parseIso2709, parseMarcXml, toBook, writeIso2709, type BookRow } from '@/lib/marc'
import { errorMessage } from '@/lib/queries'
import { downloadFile } from '@/lib/utils'
import type { Book } from '@/types'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader, Table, Td, Th, useToast } from '@/components/ui'

/** Import a MARC 21 catalogue (.mrc / MARCXML from Koha, Evergreen, OCLC) and export the catalogue back as MARC. */
export default function LibraryImportPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [rows, setRows] = useState<BookRow[] | null>(null)
  const [file, setFile] = useState('')
  const [drag, setDrag] = useState(false)

  async function read(f: File) {
    try {
      const bytes = new Uint8Array(await f.arrayBuffer())
      if (bytes.length > 20 * 1024 * 1024) throw new Error('File is larger than 20 MB')
      const text = new TextDecoder().decode(bytes.slice(0, 200))
      const records = text.trimStart().startsWith('<') ? parseMarcXml(new TextDecoder().decode(bytes)) : parseIso2709(bytes)
      if (!records.length) throw new Error('No MARC records found — is this an ISO 2709 (.mrc) or MARCXML file?')
      setRows(records.map(toBook))
      setFile(f.name)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not read the file', 'error')
    }
  }
  const save = useMutation({
    mutationFn: () => api.post<{ added: number; updated: number }>('/library/import', { records: rows!.filter((r) => r.title) }),
    onSuccess: (r) => { toast(`${r.added} new titles, ${r.updated} titles got extra copies`); setRows(null); void qc.invalidateQueries({ queryKey: ['books'] }) },
    onError: (e) => toast(errorMessage(e), 'error'),
  })
  const exportCatalogue = async () => {
    const books = await api.get<Book[]>('/library/all')
    downloadFile('catalogue.mrc', writeIso2709(books.map(fromBook)), 'application/marc')
  }
  const sample = () => {
    const demo = [
      { isbn: '9780262046305', title: 'Introduction to Algorithms', author: 'Cormen, Thomas H.', year: 2022, category: 'Computer science', shelf: '005.1 COR', copies: 3 },
      { isbn: '9789353160807', title: 'Concepts of Physics: Volume 1', author: 'Verma, H. C.', year: 2019, category: 'Science', shelf: '530 VER', copies: 5 },
      { isbn: '9780143454106', title: 'Wings of Fire', author: 'Kalam, A. P. J. Abdul', year: 2008, category: 'Literature', shelf: '920 KAL', copies: 2 },
      { isbn: '', title: 'Panchatantra Tales', author: 'Vishnu Sharma', year: 2015, category: 'Literature', shelf: '398 VIS', copies: 4 },
    ]
    downloadFile('sample-koha-export.mrc', writeIso2709(demo.map(fromBook)), 'application/marc')
  }
  const ok = rows?.filter((r) => r.title).length ?? 0
  const warn = rows?.filter((r) => r.issues.length).length ?? 0

  return (
    <>
      <Link to="/library" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4 rtl:rotate-180" />Library</Link>
      <PageHeader title="MARC 21 import & export" description="Bring your catalogue from Koha, Evergreen, SOUL or OCLC — and send it back"
        actions={<><Button variant="outline" onClick={sample}><Download />Sample .mrc</Button><Button variant="outline" onClick={exportCatalogue}><Upload />Export catalogue</Button></>} />
      {!rows ? (
        <label onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) void read(f) }}
          className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-12 text-center transition ${drag ? 'border-brand bg-brand-soft' : 'border-border bg-card hover:bg-muted'}`}>
          <FileUp className="size-8 text-muted-foreground" />
          <span className="font-medium">Drop a .mrc or MARCXML file, or click to choose</span>
          <span className="text-sm text-muted-foreground">Reads 020 ISBN, 100 author, 245 title, 260/264 year, 082 Dewey class and 952/852 holdings (one copy per item)</span>
          <input type="file" accept=".mrc,.marc,.xml,.marcxml" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f) }} />
        </label>
      ) : (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">{file} · {rows.length} records</CardTitle>
              <div className="flex gap-2"><Button variant="outline" onClick={() => setRows(null)}>Choose another file</Button><Button loading={save.isPending} disabled={!ok} onClick={() => save.mutate()}><CheckCircle2 />Import {ok} titles</Button></div>
            </div>
            {warn > 0 && <p className="flex items-center gap-1.5 text-sm text-warning"><AlertTriangle className="size-4" />{warn} record(s) have warnings — they will still import; records without a title are skipped.</p>}
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            {!rows.length ? <EmptyState title="No records" /> : (
              <Table>
                <thead><tr><Th>Title</Th><Th>Author</Th><Th>ISBN</Th><Th>Year</Th><Th>Category</Th><Th>Copies</Th><Th>Checks</Th></tr></thead>
                <tbody>{rows.slice(0, 200).map((r, i) => (
                  <tr key={i}>
                    <Td className="font-medium">{r.title || <span className="text-danger">—</span>}</Td><Td>{r.author}</Td><Td className="tabular-nums">{r.isbn || '—'}</Td><Td>{r.year || '—'}</Td><Td>{r.category}</Td><Td className="tabular-nums">{r.copies}</Td>
                    <Td>{r.issues.length ? r.issues.map((x) => <Badge key={x} variant="warning" className="me-1">{x}</Badge>) : <Badge variant="success">ok</Badge>}</Td>
                  </tr>
                ))}</tbody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}
    </>
  )
}
