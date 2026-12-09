// MARC 21 bibliographic records: ISO 2709 (.mrc) reader/writer and MARCXML reader.
// Enough of the format for catalogue exchange with Koha, Evergreen, KOHA-based union catalogues and OCLC.

export interface MarcField { tag: string; ind?: string; value?: string; sub?: [string, string][] }
export interface MarcRecord { leader: string; fields: MarcField[] }
export interface BookRow { isbn: string; title: string; author: string; year: number; category: string; copies: number; shelf: string; issues: string[] }

const FT = '\x1e' // field terminator
const RT = '\x1d' // record terminator
const SD = '\x1f' // subfield delimiter

/** Parse ISO 2709 bytes (UTF-8) into records. */
export function parseIso2709(bytes: Uint8Array): MarcRecord[] {
  const out: MarcRecord[] = []
  const dec = new TextDecoder()
  let pos = 0
  while (pos + 24 <= bytes.length) {
    const len = Number(dec.decode(bytes.slice(pos, pos + 5)))
    if (!len || pos + len > bytes.length) break
    const rec = bytes.slice(pos, pos + len)
    const leader = dec.decode(rec.slice(0, 24))
    const base = Number(leader.slice(12, 17))
    const fields: MarcField[] = []
    for (let d = 24; d + 12 <= base - 1; d += 12) {
      const entry = dec.decode(rec.slice(d, d + 12))
      const tag = entry.slice(0, 3)
      const flen = Number(entry.slice(3, 7))
      const start = Number(entry.slice(7, 12))
      const raw = dec.decode(rec.slice(base + start, base + start + flen)).replace(new RegExp(`[${FT}${RT}]+$`), '')
      if (tag < '010') fields.push({ tag, value: raw })
      else {
        const [ind, ...subs] = raw.split(SD)
        fields.push({ tag, ind: ind.padEnd(2, ' ').slice(0, 2), sub: subs.filter(Boolean).map((s) => [s[0], s.slice(1)] as [string, string]) })
      }
    }
    out.push({ leader, fields })
    pos += len
  }
  return out
}

/** Parse MARCXML (http://www.loc.gov/MARC21/slim). */
export function parseMarcXml(text: string): MarcRecord[] {
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('Not valid XML')
  return [...doc.getElementsByTagNameNS('*', 'record')].map((r) => ({
    leader: r.getElementsByTagNameNS('*', 'leader')[0]?.textContent ?? '',
    fields: [
      ...[...r.getElementsByTagNameNS('*', 'controlfield')].map((c) => ({ tag: c.getAttribute('tag') ?? '', value: c.textContent ?? '' })),
      ...[...r.getElementsByTagNameNS('*', 'datafield')].map((d) => ({
        tag: d.getAttribute('tag') ?? '', ind: `${d.getAttribute('ind1') ?? ' '}${d.getAttribute('ind2') ?? ' '}`,
        sub: [...d.getElementsByTagNameNS('*', 'subfield')].map((s) => [s.getAttribute('code') ?? '', s.textContent ?? ''] as [string, string]),
      })),
    ],
  }))
}

/** Write records as ISO 2709 (UTF-8, leader position 9 = 'a'). */
export function writeIso2709(records: MarcRecord[]): Uint8Array {
  const enc = new TextEncoder()
  const chunks: Uint8Array[] = []
  for (const r of records) {
    const data: Uint8Array[] = []
    let dir = ''
    let offset = 0
    for (const f of r.fields) {
      const body = enc.encode((f.value ?? `${f.ind ?? '  '}${(f.sub ?? []).map(([c, v]) => `${SD}${c}${v}`).join('')}`) + FT)
      dir += `${f.tag}${String(body.length).padStart(4, '0')}${String(offset).padStart(5, '0')}`
      data.push(body)
      offset += body.length
    }
    const base = 24 + dir.length + 1
    const total = base + offset + 1
    const leader = `${String(total).padStart(5, '0')}nam a22${String(base).padStart(5, '0')}   4500`
    chunks.push(enc.encode(leader + dir + FT), ...data, enc.encode(RT))
  }
  const size = chunks.reduce((a, c) => a + c.length, 0)
  const out = new Uint8Array(size)
  let p = 0
  chunks.forEach((c) => { out.set(c, p); p += c.length })
  return out
}

const sub = (r: MarcRecord, tag: string, code: string) => r.fields.find((f) => f.tag === tag)?.sub?.find(([c]) => c === code)?.[1]?.trim()
// ISBD clean-up: drop trailing " /", " :", "," etc., and a final full stop unless it ends an initial ("Thomas H.")
const clean = (s?: string) => (s ?? '').trim().replace(/\s*[/:;,=]$/, '').replace(/(?<!(?:^|[\s.])\p{Lu})\.$/u, '').trim()

// Dewey Decimal hundreds → library category
const DDC: [number, string][] = [[0, 'Computer science'], [100, 'Philosophy'], [200, 'Religion'], [300, 'Social sciences'], [400, 'Language'], [500, 'Science'], [600, 'Technology'], [700, 'Arts'], [800, 'Literature'], [900, 'History']]

/** Map a bibliographic record to a catalogue row (020 ISBN, 100/110 author, 245 title, 260/264 year, 082 DDC, 852/952 holdings). */
export function toBook(r: MarcRecord): BookRow {
  const issues: string[] = []
  const isbn = (sub(r, '020', 'a') ?? '').replace(/[^0-9Xx]/g, '').slice(0, 13)
  const title = [clean(sub(r, '245', 'a')), clean(sub(r, '245', 'b'))].filter(Boolean).join(': ')
  const author = clean(sub(r, '100', 'a') ?? sub(r, '110', 'a') ?? sub(r, '700', 'a'))
  const yearRaw = sub(r, '264', 'c') ?? sub(r, '260', 'c') ?? r.fields.find((f) => f.tag === '008')?.value?.slice(7, 11)
  const year = Number(yearRaw?.match(/\d{4}/)?.[0]) || 0
  const ddc = Number((sub(r, '082', 'a') ?? '').match(/^\d{1,3}/)?.[0])
  const category = Number.isFinite(ddc) && sub(r, '082', 'a') ? [...DDC].reverse().find(([n]) => ddc >= n)![1] : clean(sub(r, '650', 'a')) || 'General'
  const holdings = r.fields.filter((f) => f.tag === '952' || f.tag === '852')
  const shelf = clean(sub(r, '952', 'o') ?? sub(r, '852', 'h') ?? sub(r, '082', 'a')) || 'NEW'
  if (!title) issues.push('No title (245 $a)')
  if (!author) issues.push('No author (100 $a)')
  if (!isbn) issues.push('No ISBN (020 $a)')
  else if (![10, 13].includes(isbn.length)) issues.push(`ISBN “${isbn}” is not 10 or 13 digits`)
  return { isbn, title, author: author || 'Unknown', year, category, copies: Math.max(1, holdings.length), shelf, issues }
}

/** Build a MARC record from a catalogue row (for export to Koha and union catalogues). */
export function fromBook(b: { isbn: string; title: string; author: string; year: number; category: string; shelf: string; copies: number }): MarcRecord {
  const [main, ...rest] = b.title.split(': ')
  return {
    leader: '',
    fields: [
      { tag: '001', value: b.isbn || b.title.slice(0, 12) },
      { tag: '008', value: `${new Date().toISOString().slice(2, 10).replace(/-/g, '')}s${b.year}    xx            000 0 eng d` },
      ...(b.isbn ? [{ tag: '020', ind: '  ', sub: [['a', b.isbn]] as [string, string][] }] : []),
      { tag: '100', ind: '1 ', sub: [['a', b.author]] },
      { tag: '245', ind: '10', sub: [['a', rest.length ? `${main} :` : main], ...(rest.length ? [['b', rest.join(': ')] as [string, string]] : [])] },
      { tag: '264', ind: ' 1', sub: [['c', String(b.year)]] },
      { tag: '650', ind: ' 0', sub: [['a', b.category]] },
      ...Array.from({ length: b.copies }, (_, i) => ({ tag: '952', ind: '  ', sub: [['o', b.shelf], ['p', `${(b.isbn || 'BK').slice(-6)}-${i + 1}`], ['y', 'BK']] as [string, string][] })),
    ],
  }
}
