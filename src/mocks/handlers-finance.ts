// Phase 9 finance: double-entry accounts, statements, manual journals, bank reconciliation, store & purchasing.
import { http } from 'msw'
import { persist } from './db'
import type { Db } from './seed'
import { ApiError, audit, auth, byTenant, handle, requireRole } from './handlers'
import { CHART, balances, journalsFor, statements } from './ledger'
import type { Journal, PurchaseOrder } from '@/types'

const now = () => new Date().toISOString()
const today = () => now().slice(0, 10)
const rid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const r2 = (n: number) => Math.round(n * 100) / 100
const acct = (code: string) => CHART.find((a) => a.code === code)
const bankAmount = (j: Journal) => r2(j.lines.filter((l) => l.account === '1000').reduce((a, l) => a + l.debit - l.credit, 0))
const stockOf = (db: Db, itemId: string) => db.stockMoves.filter((m) => m.itemId === itemId).reduce((a, m) => a + m.qty, 0)
const poTotal = (po: PurchaseOrder) => { const base = po.lines.reduce((a, l) => a + l.qty * l.rate, 0); return { base: r2(base), gst: r2((base * po.gstPct) / 100), total: r2(base * (1 + po.gstPct / 100)) } }

function bankView(db: Db, tenantId: string) {
  const js = journalsFor(db, tenantId).filter((j) => j.lines.some((l) => l.account === '1000'))
  const lines = byTenant(db.bankLines, tenantId).sort((a, b) => b.date.localeCompare(a.date))
  const matched = new Set(lines.map((l) => l.matchedJournalId).filter(Boolean))
  const from = lines.length ? lines.reduce((m, l) => (l.date < m ? l.date : m), lines[0].date) : today()
  const openBook = js.filter((j) => j.date >= from && !matched.has(j.id))
  const book = r2(js.reduce((a, j) => a + bankAmount(j), 0))
  const unpresented = r2(openBook.reduce((a, j) => a + bankAmount(j), 0))
  const unrecorded = r2(lines.filter((l) => !l.matchedJournalId).reduce((a, l) => a + l.amount, 0))
  return {
    lines: lines.map((l) => ({ ...l, journal: l.matchedJournalId ? js.find((j) => j.id === l.matchedJournalId)?.narration : undefined, suggestions: l.matchedJournalId ? [] : openBook.filter((j) => Math.abs(bankAmount(j) - l.amount) < 0.01 && Math.abs(Date.parse(j.date) - Date.parse(l.date)) <= 7 * 86400_000).slice(0, 3).map((j) => ({ id: j.id, date: j.date, narration: j.narration })) })),
    openBook: openBook.map((j) => ({ id: j.id, date: j.date, narration: j.narration, amount: bankAmount(j) })),
    summary: { bookBalance: book, statementFrom: from, unmatchedBank: lines.filter((l) => !l.matchedJournalId).length, unmatchedBook: openBook.length, unpresented, unrecorded, matched: lines.filter((l) => l.matchedJournalId).length, total: lines.length },
  }
}

export const financeHandlers = [
  // ---------------- accounts ----------------
  http.get('/api/accounts/summary', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const to = url.searchParams.get('to') ?? today()
    const from = url.searchParams.get('from') ?? `${Number(to.slice(0, 4)) - (Number(to.slice(5, 7)) < 4 ? 1 : 0)}-04-01` // Indian financial year by default
    const st = statements(db, tenant!.id, from, to)
    const bal = (code: string) => st.balanceSheet.assets.concat(st.balanceSheet.liabilities).find((a) => a.code === code)?.balance ?? 0
    return { from, to, currency: tenant!.currency, ...st, kpis: { cashAndBank: r2(bal('1000') + bal('1010')), receivables: bal('1100'), payables: r2(bal('2000') + bal('2100')), statutory: r2(bal('2200') + bal('2210') + bal('2220') + bal('2230')), surplus: st.incomeExpenditure.surplus } }
  })),

  http.get('/api/accounts/journals', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const from = url.searchParams.get('from') ?? '0000'; const to = url.searchParams.get('to') ?? '9999'
    const account = url.searchParams.get('account'); const source = url.searchParams.get('source')
    const js = journalsFor(db, tenant!.id).filter((j) => j.date >= from && j.date <= to && (!account || j.lines.some((l) => l.account === account)) && (!source || j.source === source))
    return { chart: CHART, journals: js.reverse().slice(0, 600).map((j) => ({ ...j, total: r2(j.lines.reduce((a, l) => a + l.debit, 0)), lines: j.lines.map((l) => ({ ...l, name: acct(l.account)?.name })) })), count: js.length }
  })),

  http.get('/api/accounts/ledger/:code', handle<{ code: string }>(({ request, params, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const a = acct(params.code)
    if (!a) throw new ApiError(404, 'Unknown account')
    const from = url.searchParams.get('from') ?? '0000'; const to = url.searchParams.get('to') ?? '9999'
    const js = journalsFor(db, tenant!.id)
    const opening = balances(js.filter((j) => j.date < from)).find((x) => x.code === a.code)!.balance
    const debitNatural = a.type === 'ASSET' || a.type === 'EXPENSE'
    let run = opening
    const rows = js.filter((j) => j.date >= from && j.date <= to && j.lines.some((l) => l.account === a.code)).map((j) => {
      const d = j.lines.filter((l) => l.account === a.code).reduce((s, l) => s + l.debit, 0); const c = j.lines.filter((l) => l.account === a.code).reduce((s, l) => s + l.credit, 0)
      run = r2(run + (debitNatural ? d - c : c - d))
      return { id: j.id, date: j.date, narration: j.narration, source: j.source, debit: r2(d), credit: r2(c), balance: run }
    })
    return { account: a, opening, closing: run, rows: rows.reverse().slice(0, 500) }
  })),

  http.post('/api/accounts/journals', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { date: string; narration: string; lines: { account: string; debit: number; credit: number }[] }
    const lines = (b.lines ?? []).map((l) => ({ account: l.account, debit: r2(Number(l.debit) || 0), credit: r2(Number(l.credit) || 0) })).filter((l) => l.debit || l.credit)
    if (!b.narration?.trim()) throw new ApiError(400, 'Add a narration')
    if (!b.date || b.date > today()) throw new ApiError(400, 'Journal date cannot be in the future')
    if (lines.length < 2) throw new ApiError(400, 'A journal needs at least two lines')
    if (lines.some((l) => !acct(l.account) || (l.debit && l.credit) || l.debit < 0 || l.credit < 0)) throw new ApiError(400, 'Each line needs a valid account and either a debit or a credit')
    const dr = r2(lines.reduce((a, l) => a + l.debit, 0)); const cr = r2(lines.reduce((a, l) => a + l.credit, 0))
    if (dr !== cr) throw new ApiError(400, `Debits (${dr}) and credits (${cr}) must be equal`)
    const j: Journal = { id: rid('j-man'), tenantId: tenant!.id, date: b.date, narration: b.narration.trim(), source: 'MANUAL', ref: `JV-${String(byTenant(db.journals, tenant!.id).filter((x) => x.source === 'MANUAL').length + 1).padStart(4, '0')}`, lines, by: user.name }
    db.journals.push(j)
    audit(db, user, `Journal ${j.ref}: ${j.narration} (${dr})`, 'Accounts')
    persist()
    return j
  })),

  // ---------------- bank reconciliation ----------------
  http.get('/api/bank', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    return bankView(db, tenant!.id)
  })),

  http.post('/api/bank/auto-match', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const js = journalsFor(db, tenant!.id).filter((j) => j.lines.some((l) => l.account === '1000'))
    const used = new Set(byTenant(db.bankLines, tenant!.id).map((l) => l.matchedJournalId).filter(Boolean))
    let n = 0
    for (const l of byTenant(db.bankLines, tenant!.id).filter((x) => !x.matchedJournalId).sort((a, b) => a.date.localeCompare(b.date))) {
      const cands = js.filter((j) => !used.has(j.id) && Math.abs(bankAmount(j) - l.amount) < 0.01 && Math.abs(Date.parse(j.date) - Date.parse(l.date)) <= 7 * 86400_000)
      // prefer the same reference, then the nearest date
      const best = cands.find((j) => j.ref && l.reference && j.ref === l.reference) ?? cands.sort((a, b) => Math.abs(Date.parse(a.date) - Date.parse(l.date)) - Math.abs(Date.parse(b.date) - Date.parse(l.date)))[0]
      if (best) { l.matchedJournalId = best.id; l.matchedBy = 'AUTO'; used.add(best.id); n++ }
    }
    audit(db, user, `Bank auto-match: ${n} line(s) matched`, 'Accounts')
    persist()
    return { ...bankView(db, tenant!.id).summary, matchedNow: n }
  })),

  http.post('/api/bank/lines/:id/match', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const l = byTenant(db.bankLines, tenant!.id).find((x) => x.id === params.id)
    const { journalId } = (await request.json()) as { journalId: string | null }
    if (!l) throw new ApiError(404, 'Bank line not found')
    if (journalId) {
      const j = journalsFor(db, tenant!.id).find((x) => x.id === journalId)
      if (!j) throw new ApiError(404, 'Journal not found')
      if (Math.abs(bankAmount(j) - l.amount) > 0.01) throw new ApiError(400, `Amounts differ (bank ${l.amount}, book ${bankAmount(j)})`)
      if (byTenant(db.bankLines, tenant!.id).some((x) => x.matchedJournalId === journalId && x.id !== l.id)) throw new ApiError(409, 'That entry is already matched to another bank line')
    }
    l.matchedJournalId = journalId ?? undefined; l.matchedBy = journalId ? 'MANUAL' : undefined
    persist()
    return l
  })),

  http.post('/api/bank/lines/:id/post', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const l = byTenant(db.bankLines, tenant!.id).find((x) => x.id === params.id)
    if (!l || l.matchedJournalId) throw new ApiError(404, 'Unmatched bank line not found')
    const { account, narration } = (await request.json()) as { account: string; narration?: string }
    if (!acct(account) || account === '1000') throw new ApiError(400, 'Choose the other account (e.g. bank charges, interest income, fees receivable)')
    const amt = Math.abs(l.amount)
    const j: Journal = { id: rid('j-bank'), tenantId: tenant!.id, date: l.date, narration: narration?.trim() || l.description, source: 'BANK', ref: l.reference, lines: l.amount > 0 ? [{ account: '1000', debit: amt, credit: 0 }, { account, debit: 0, credit: amt }] : [{ account, debit: amt, credit: 0 }, { account: '1000', debit: 0, credit: amt }], by: user.name }
    db.journals.push(j)
    l.matchedJournalId = j.id; l.matchedBy = 'MANUAL'
    audit(db, user, `Recorded bank item ${l.reference} to ${acct(account)!.name}`, 'Accounts')
    persist()
    return j
  })),

  http.post('/api/bank/import', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { csv } = (await request.json()) as { csv: string }
    const rows = (csv ?? '').split(/\r?\n/).map((r) => r.split(',').map((c) => c.replace(/^"|"$/g, '').trim())).filter((r) => r.length >= 3 && /^\d{4}-\d{2}-\d{2}$/.test(r[0]))
    if (!rows.length) throw new ApiError(400, 'No rows found — expected Date (YYYY-MM-DD), Description, Amount, Reference')
    let added = 0
    for (const [date, description, amount, reference = ''] of rows) {
      const amt = Number(amount)
      if (!Number.isFinite(amt) || !amt) continue
      if (byTenant(db.bankLines, tenant!.id).some((x) => x.date === date && x.amount === amt && x.reference === reference)) continue
      db.bankLines.push({ id: rid('bl'), tenantId: tenant!.id, date, description, amount: amt, reference }); added++
    }
    audit(db, user, `Imported ${added} bank statement line(s)`, 'Accounts')
    persist()
    return { added, skipped: rows.length - added }
  })),

  // ---------------- store & purchasing ----------------
  http.get('/api/store', handle(({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const items = byTenant(db.stockItems, tenant!.id).map((i) => { const qty = stockOf(db, i.id); return { ...i, qty, value: r2(qty * i.unitCost), low: qty <= i.reorderLevel, onOrder: byTenant(db.purchaseOrders, tenant!.id).filter((p) => p.status === 'APPROVED').reduce((a, p) => a + p.lines.filter((l) => l.itemId === i.id).reduce((s, l) => s + l.qty, 0), 0) } })
    const vendors = byTenant(db.vendors, tenant!.id)
    return {
      items, vendors,
      orders: byTenant(db.purchaseOrders, tenant!.id).sort((a, b) => b.date.localeCompare(a.date)).map((p) => ({ ...p, vendor: vendors.find((v) => v.id === p.vendorId)?.name, ...poTotal(p), lineItems: p.lines.map((l) => ({ ...l, name: items.find((i) => i.id === l.itemId)?.name })) })),
      moves: byTenant(db.stockMoves, tenant!.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60).map((m) => ({ ...m, item: items.find((i) => i.id === m.itemId)?.name })),
      stats: { value: r2(items.reduce((a, i) => a + i.value, 0)), low: items.filter((i) => i.low).length, openOrders: byTenant(db.purchaseOrders, tenant!.id).filter((p) => p.status === 'APPROVED' || p.status === 'DRAFT').length, payable: r2(byTenant(db.purchaseOrders, tenant!.id).filter((p) => p.status === 'RECEIVED').reduce((a, p) => a + poTotal(p).total, 0)) },
    }
  })),

  http.post('/api/store/issue', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { itemId: string; qty: number; department: string }
    const it = byTenant(db.stockItems, tenant!.id).find((i) => i.id === b.itemId)
    const qty = Math.round(Number(b.qty))
    if (!it || !(qty > 0) || !b.department?.trim()) throw new ApiError(400, 'Choose an item, a quantity and the department')
    const have = stockOf(db, it.id)
    if (qty > have) throw new ApiError(409, `Only ${have} ${it.unit} in stock`)
    db.stockMoves.push({ id: rid('mv'), tenantId: tenant!.id, itemId: it.id, date: today(), qty: -qty, type: 'ISSUE', rate: it.unitCost, ref: `ISS-${Date.now().toString(36).toUpperCase()}`, department: b.department.trim(), by: user.name })
    persist()
    return { left: have - qty, low: have - qty <= it.reorderLevel }
  })),

  http.post('/api/store/items', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { name: string; category: string; unit: string; reorderLevel: number; unitCost: number }
    if (!b.name?.trim() || !(Number(b.unitCost) > 0)) throw new ApiError(400, 'Name and unit cost are required')
    const it = { id: rid('itm'), tenantId: tenant!.id, name: b.name.trim(), category: b.category?.trim() || 'General', unit: b.unit?.trim() || 'unit', reorderLevel: Math.max(0, Math.round(Number(b.reorderLevel) || 0)), unitCost: r2(Number(b.unitCost)) }
    db.stockItems.push(it)
    persist()
    return it
  })),

  http.post('/api/store/po', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { vendorId: string; lines: { itemId: string; qty: number; rate: number }[]; gstPct: number }
    if (!byTenant(db.vendors, tenant!.id).some((v) => v.id === b.vendorId)) throw new ApiError(400, 'Choose a vendor')
    const lines = (b.lines ?? []).filter((l) => byTenant(db.stockItems, tenant!.id).some((i) => i.id === l.itemId) && l.qty > 0 && l.rate > 0).map((l) => ({ itemId: l.itemId, qty: Math.round(l.qty), rate: r2(l.rate) }))
    if (!lines.length) throw new ApiError(400, 'Add at least one item with quantity and rate')
    const po: PurchaseOrder = { id: rid('po'), tenantId: tenant!.id, number: `${tenant!.shortName}/PO/${String(101 + byTenant(db.purchaseOrders, tenant!.id).length).padStart(4, '0')}`, vendorId: b.vendorId, date: today(), lines, gstPct: Math.max(0, Math.min(28, Number(b.gstPct) || 0)), status: 'DRAFT', by: user.name }
    db.purchaseOrders.push(po)
    persist()
    return po
  })),

  http.patch('/api/store/po/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const po = byTenant(db.purchaseOrders, tenant!.id).find((p) => p.id === params.id)
    if (!po) throw new ApiError(404, 'Purchase order not found')
    const { action } = (await request.json()) as { action: 'approve' | 'receive' | 'pay' | 'cancel' }
    const need: Record<string, PurchaseOrder['status']> = { approve: 'DRAFT', receive: 'APPROVED', pay: 'RECEIVED' }
    if (action === 'cancel') { if (po.status !== 'DRAFT' && po.status !== 'APPROVED') throw new ApiError(400, 'Received orders cannot be cancelled'); po.status = 'CANCELLED' }
    else {
      if (po.status !== need[action]) throw new ApiError(400, `Order is ${po.status.toLowerCase()} — it must be ${need[action].toLowerCase()} to ${action}`)
      if (action === 'approve') { if (po.by === user.name && poTotal(po).total > (tenant!.currency === 'INR' ? 50000 : 2500)) throw new ApiError(403, 'Orders above the limit need a second person to approve (maker–checker)'); po.status = 'APPROVED'; po.approvedBy = user.name }
      if (action === 'receive') { po.status = 'RECEIVED'; po.receivedAt = now(); po.lines.forEach((l, i) => db.stockMoves.push({ id: rid(`mv${i}`), tenantId: tenant!.id, itemId: l.itemId, date: today(), qty: l.qty, type: 'RECEIPT', rate: l.rate, ref: po.number, by: user.name })) }
      if (action === 'pay') { po.status = 'PAID'; po.paidAt = now() }
    }
    audit(db, user, `Purchase order ${po.number}: ${action}`, 'Store')
    persist()
    return po
  })),
]
