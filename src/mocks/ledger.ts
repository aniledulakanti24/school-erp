// Double-entry accounting engine. Journals are derived from source documents (fee invoices, receipts, payroll,
// purchase orders, store issues) so the books always agree with the modules; manual and bank journals are stored.
import type { Db } from './seed'
import { invoiceView } from './handlers-phase2'
import type { Journal, LedgerAccount } from '@/types'
import { EXPENSE_CATS, type Expense } from '@/lib/expenseTypes'

export const CHART: LedgerAccount[] = [
  { code: '1000', name: 'Bank — current account', type: 'ASSET' }, { code: '1010', name: 'Cash in hand', type: 'ASSET' },
  { code: '1100', name: 'Fees receivable', type: 'ASSET' }, { code: '1200', name: 'Store inventory', type: 'ASSET' },
  { code: '2000', name: 'Accounts payable (vendors)', type: 'LIABILITY' }, { code: '2100', name: 'Salaries payable', type: 'LIABILITY' },
  { code: '2200', name: 'TDS payable', type: 'LIABILITY' }, { code: '2210', name: 'Provident fund payable', type: 'LIABILITY' },
  { code: '2220', name: 'ESI payable', type: 'LIABILITY' }, { code: '2230', name: 'Professional tax payable', type: 'LIABILITY' },
  { code: '2240', name: 'GST input / payable', type: 'LIABILITY' }, { code: '2250', name: 'Gratuity provision', type: 'LIABILITY' },
  { code: '3000', name: 'Corpus fund', type: 'EQUITY' },
  { code: '4000', name: 'Tuition & fee income', type: 'INCOME' }, { code: '4100', name: 'Interest & other income', type: 'INCOME' },
  { code: '5000', name: 'Salaries & wages', type: 'EXPENSE' }, { code: '5010', name: 'Employer contributions', type: 'EXPENSE' },
  { code: '5100', name: 'Consumables & supplies', type: 'EXPENSE' }, { code: '5200', name: 'Bank charges', type: 'EXPENSE' },
  { code: '5300', name: 'Concessions & scholarships', type: 'EXPENSE' }, { code: '5400', name: 'Electricity & utilities', type: 'EXPENSE' },
  { code: '5500', name: 'Repairs & maintenance', type: 'EXPENSE' },
]
const r2 = (n: number) => Math.round(n * 100) / 100
const deductionAccount = (label: string) => (/tds|income tax/i.test(label) ? '2200' : /provident|pf/i.test(label) ? '2210' : /esi/i.test(label) ? '2220' : /professional/i.test(label) ? '2230' : '2100')

/** Every journal for a tenant: derived from source documents plus stored manual / bank / opening journals. */
export function journalsFor(db: Db, tenantId: string): Journal[] {
  const out: Journal[] = []
  for (const inv of db.invoices.filter((i) => i.tenantId === tenantId)) {
    const v = invoiceView(db, inv)
    const gross = r2(inv.items.reduce((a, it) => a + it.amount, 0) + (inv.lateFee ?? 0))
    const lines = [{ account: '1100', debit: r2(gross - inv.discount), credit: 0 }, ...(inv.discount ? [{ account: '5300', debit: inv.discount, credit: 0 }] : []), { account: '4000', debit: 0, credit: gross }]
    out.push({ id: `j-inv-${inv.id}`, tenantId, date: inv.issuedOn, narration: `Fee invoice ${inv.number} · ${v.learnerName}`, source: 'FEE', ref: inv.number, lines })
    inv.payments.forEach((p) => out.push({ id: `j-rcpt-${p.id}`, tenantId, date: p.at.slice(0, 10), narration: `Receipt ${p.reference} · ${v.learnerName} (${p.method.toLowerCase().replace('_', ' ')})`, source: 'RECEIPT', ref: p.reference, lines: [{ account: p.method === 'CASH' ? '1010' : '1000', debit: p.amount, credit: 0 }, { account: '1100', debit: 0, credit: p.amount }] }))
  }
  for (const run of db.payrollRuns.filter((r) => r.tenantId === tenantId && r.status === 'FINALISED')) {
    const date = `${run.month}-28`
    const agg = new Map<string, { debit: number; credit: number }>()
    const add = (a: string, d: number, c: number) => { const x = agg.get(a) ?? { debit: 0, credit: 0 }; x.debit += d; x.credit += c; agg.set(a, x) }
    for (const s of run.payslips) {
      add('5000', s.gross, 0)
      s.deductions.forEach((d) => add(deductionAccount(d.label), 0, d.amount))
      s.employer.forEach((e) => { add('5010', e.amount, 0); add(/gratuity/i.test(e.label) ? '2250' : deductionAccount(e.label), 0, e.amount) })
      add('2100', 0, s.net)
    }
    out.push({ id: `j-pay-${run.id}`, tenantId, date, narration: `Payroll ${run.month} (${run.payslips.length} staff)`, source: 'PAYROLL', ref: run.id, lines: [...agg].map(([account, v]) => ({ account, debit: r2(v.debit), credit: r2(v.credit) })) })
    const net = r2(run.payslips.reduce((a, s) => a + s.net, 0))
    const paid = new Date(`${run.month}-28T00:00:00Z`); paid.setUTCDate(paid.getUTCDate() + 3)
    out.push({ id: `j-sal-${run.id}`, tenantId, date: paid.toISOString().slice(0, 10), narration: `Salaries paid ${run.month}`, source: 'PAYROLL', ref: `SAL-${run.month}`, lines: [{ account: '2100', debit: net, credit: 0 }, { account: '1000', debit: 0, credit: net }] })
  }
  for (const po of db.purchaseOrders.filter((p) => p.tenantId === tenantId)) {
    const base = r2(po.lines.reduce((a, l) => a + l.qty * l.rate, 0)); const gst = r2((base * po.gstPct) / 100)
    const vendor = db.vendors.find((v) => v.id === po.vendorId)?.name ?? 'Vendor'
    if (po.receivedAt) out.push({ id: `j-grn-${po.id}`, tenantId, date: po.receivedAt.slice(0, 10), narration: `Goods received ${po.number} · ${vendor}`, source: 'PURCHASE', ref: po.number, lines: [{ account: '1200', debit: base, credit: 0 }, ...(gst ? [{ account: '2240', debit: gst, credit: 0 }] : []), { account: '2000', debit: 0, credit: r2(base + gst) }] })
    if (po.paidAt) out.push({ id: `j-vp-${po.id}`, tenantId, date: po.paidAt.slice(0, 10), narration: `Payment to ${vendor} for ${po.number}`, source: 'VENDOR_PAYMENT', ref: `VP-${po.number}`, lines: [{ account: '2000', debit: r2(base + gst), credit: 0 }, { account: '1000', debit: 0, credit: r2(base + gst) }] })
  }
  for (const m of db.stockMoves.filter((x) => x.tenantId === tenantId && x.type === 'ISSUE')) {
    const amt = r2(Math.abs(m.qty) * m.rate)
    const item = db.stockItems.find((i) => i.id === m.itemId)?.name ?? 'item'
    out.push({ id: `j-iss-${m.id}`, tenantId, date: m.date, narration: `Store issue: ${Math.abs(m.qty)} × ${item} to ${m.department}`, source: 'ISSUE', ref: m.ref, lines: [{ account: '5100', debit: amt, credit: 0 }, { account: '1200', debit: 0, credit: amt }] })
  }
  // approved day-to-day expenses (Expenditure module): expense account debited, cash or bank credited
  for (const x of ((db as Db & { expenses?: Expense[] }).expenses ?? []).filter((e) => e.tenantId === tenantId && e.status === 'APPROVED')) {
    out.push({ id: `j-exp-${x.id}`, tenantId, date: x.date, narration: `${EXPENSE_CATS[x.category].label} · ${x.payee}`, source: 'EXPENSE', ref: x.number, lines: [{ account: EXPENSE_CATS[x.category].account, debit: r2(x.amount), credit: 0 }, { account: x.mode === 'CASH' ? '1010' : '1000', debit: 0, credit: r2(x.amount) }] })
  }
  out.push(...db.journals.filter((j) => j.tenantId === tenantId))
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
}

export function balances(journals: Journal[], from = '0000', to = '9999') {
  const b = new Map<string, { debit: number; credit: number }>()
  journals.filter((j) => j.date >= from && j.date <= to).forEach((j) => j.lines.forEach((l) => { const x = b.get(l.account) ?? { debit: 0, credit: 0 }; x.debit += l.debit; x.credit += l.credit; b.set(l.account, x) }))
  return CHART.map((a) => { const x = b.get(a.code) ?? { debit: 0, credit: 0 }; const natural = a.type === 'ASSET' || a.type === 'EXPENSE' ? x.debit - x.credit : x.credit - x.debit; return { ...a, debit: r2(x.debit), credit: r2(x.credit), balance: r2(natural) } })
}

export function statements(db: Db, tenantId: string, from: string, to: string) {
  const js = journalsFor(db, tenantId)
  const period = balances(js, from, to)
  const all = balances(js, '0000', to)
  const income = period.filter((a) => a.type === 'INCOME'); const expense = period.filter((a) => a.type === 'EXPENSE')
  const surplusPeriod = r2(income.reduce((s, a) => s + a.balance, 0) - expense.reduce((s, a) => s + a.balance, 0))
  const surplusToDate = r2(all.filter((a) => a.type === 'INCOME').reduce((s, a) => s + a.balance, 0) - all.filter((a) => a.type === 'EXPENSE').reduce((s, a) => s + a.balance, 0))
  const assets = all.filter((a) => a.type === 'ASSET'); const liabilities = all.filter((a) => a.type === 'LIABILITY'); const equity = all.filter((a) => a.type === 'EQUITY')
  const tb = all.filter((a) => a.debit || a.credit)
  return {
    trialBalance: { rows: tb.map((a) => ({ code: a.code, name: a.name, type: a.type, debit: a.balance >= 0 === (a.type === 'ASSET' || a.type === 'EXPENSE') ? Math.abs(a.balance) : 0, credit: a.balance >= 0 === (a.type === 'ASSET' || a.type === 'EXPENSE') ? 0 : Math.abs(a.balance) })) },
    incomeExpenditure: { income, expense, surplus: surplusPeriod },
    balanceSheet: { assets, liabilities, equity, surplus: surplusToDate, totalAssets: r2(assets.reduce((s, a) => s + a.balance, 0)), totalLiabilitiesEquity: r2(liabilities.reduce((s, a) => s + a.balance, 0) + equity.reduce((s, a) => s + a.balance, 0) + surplusToDate) },
  }
}
