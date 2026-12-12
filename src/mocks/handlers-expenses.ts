// Expenditure management: record bills, approve large ones, track monthly budgets per category.
// Approved expenses post to the accounts automatically (see ledger.ts).
import { http } from 'msw'
import { persist } from './db'
import { ApiError, audit, auth, handle, requireRole } from './handlers'
import type { Db } from './seed'
import type { Tenant } from '@/types'
import { EXPENSE_CATS, PAY_MODES, type Expense, type ExpenseCategory, type PayMode } from '@/lib/expenseTypes'

type EDb = Db & { expenses?: Expense[]; expenseBudgets?: Record<string, Partial<Record<ExpenseCategory, number>>>; expenseLimit?: Record<string, number>; seeded?: string[] }
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const today = () => iso(new Date())
const rnd = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return ((h >>> 0) % 10000) / 10000 }
const monthShift = (m: string, n: number) => { const d = new Date(`${m}-15T12:00:00`); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7) }

// what a typical mid-sized school spends in a month (INR); scaled for other currencies
const SEED: [ExpenseCategory, string, number, PayMode, number][] = [
  ['UTILITIES', 'State electricity board', 68000, 'BANK', 1], ['UTILITIES', 'Municipal water supply', 9000, 'BANK', 1],
  ['FUEL', 'HP Petrol Bunk, Outer Ring Rd', 21000, 'UPI', 4], ['REPAIRS', 'Sri Sai Electricals', 6500, 'CASH', 2],
  ['REPAIRS', 'CoolAir AC Services', 14500, 'BANK', 1], ['SUPPLIES', 'Sapna Book House', 8200, 'UPI', 2],
  ['HOUSEKEEPING', 'CleanPro Facility Services', 42000, 'BANK', 1], ['HOUSEKEEPING', 'Vigil Security Agency', 56000, 'BANK', 1],
  ['IT', 'ACT Fibernet', 5900, 'BANK', 1], ['EVENTS', 'Shubh Decorators', 12000, 'CASH', 1], ['BANK', 'Bank charges', 450, 'BANK', 1],
]
const DEFAULT_BUDGET: Record<ExpenseCategory, number> = { UTILITIES: 85000, FUEL: 90000, REPAIRS: 25000, SUPPLIES: 20000, HOUSEKEEPING: 100000, EVENTS: 20000, IT: 8000, RENT: 0, BANK: 1000, OTHER: 10000 }

function scale(t: Tenant) { return t.currency === 'INR' ? 1 : t.currency === 'AED' ? 0.045 : 0.012 }
function data(db: EDb, t: Tenant) {
  db.expenses ??= []; db.expenseBudgets ??= {}; db.expenseLimit ??= {}; db.seeded ??= []
  if (!db.seeded.includes(`exp:${t.id}`)) {
    db.seeded.push(`exp:${t.id}`)
    const k = scale(t)
    const thisMonth = today().slice(0, 7)
    let n = 0
    for (let back = 5; back >= 0; back--) {
      const m = monthShift(thisMonth, -back)
      const lastDay = back === 0 ? Number(today().slice(8)) : 28
      for (const [cat, payee, base, mode, times] of SEED) {
        for (let i = 0; i < times; i++) {
          const day = Math.max(1, Math.min(lastDay, Math.round(2 + rnd(`${t.id}${m}${payee}${i}`) * 25)))
          if (back === 0 && day > lastDay) continue
          const amt = Math.round(base * (0.85 + rnd(`${m}${payee}${i}a`) * 0.35) * k / 10) * 10
          const pending = back === 0 && amt * (1 / k) > 40000 && rnd(`${payee}p`) > 0.5
          n++
          db.expenses.push({ id: `${t.id}-exp-${n}`, tenantId: t.id, number: `EXP-${String(n).padStart(4, '0')}`, date: `${m}-${String(day).padStart(2, '0')}`, category: cat, amount: Math.max(10, amt), payee, mode, billNo: `B${Math.floor(rnd(`${n}${payee}`) * 90000 + 10000)}`, status: pending ? 'PENDING' : 'APPROVED', createdBy: 'Accounts office', createdAt: `${m}-${String(day).padStart(2, '0')}T10:00:00Z`, decidedBy: pending ? undefined : 'Principal' })
        }
      }
    }
    db.expenseBudgets[t.id] = Object.fromEntries(Object.entries(DEFAULT_BUDGET).map(([c, v]) => [c, Math.round(v * k)]))
    db.expenseLimit[t.id] = Math.round(25000 * k)
    persist()
  }
  return { items: db.expenses.filter((e) => e.tenantId === t.id), budget: db.expenseBudgets[t.id] ?? {}, limit: db.expenseLimit[t.id] ?? 25000 }
}

export const expenseHandlers = [
  http.get('/api/expenses', handle(({ request, url }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const { items, budget, limit } = data(db as EDb, tenant!)
    const asked = url.searchParams.get('month') ?? ''
    const month = /^\d{4}-\d{2}$/.test(asked) ? asked : today().slice(0, 7)
    const counted = items.filter((e) => e.status !== 'REJECTED')
    const inMonth = (m: string) => counted.filter((e) => e.date.startsWith(m) && e.status === 'APPROVED')
    const spent = inMonth(month).reduce((a, e) => a + e.amount, 0)
    const prev = inMonth(monthShift(month, -1)).reduce((a, e) => a + e.amount, 0)
    const cats = (Object.keys(EXPENSE_CATS) as ExpenseCategory[]).map((c) => ({ category: c, spent: inMonth(month).filter((e) => e.category === c).reduce((a, e) => a + e.amount, 0), budget: budget[c] ?? 0 })).filter((c) => c.spent || c.budget)
    const trend = Array.from({ length: 6 }, (_, i) => { const m = monthShift(month, i - 5); return { month: m, total: inMonth(m).reduce((a, e) => a + e.amount, 0) } })
    const payees = new Map<string, number>()
    inMonth(month).forEach((e) => payees.set(e.payee, (payees.get(e.payee) ?? 0) + e.amount))
    return {
      month, currency: tenant!.currency, limit, spent, prev, budgetTotal: Object.values(budget).reduce((a, b) => a + (b ?? 0), 0),
      categories: cats.sort((a, b) => b.spent - a.spent), trend,
      topPayees: [...payees].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([payee, amount]) => ({ payee, amount })),
      pending: items.filter((e) => e.status === 'PENDING').length,
      items: items.filter((e) => e.date.startsWith(month) || e.status === 'PENDING').sort((a, b) => (a.status === 'PENDING' ? -1 : 0) - (b.status === 'PENDING' ? -1 : 0) || b.date.localeCompare(a.date)),
    }
  })),
  http.post('/api/expenses', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as Partial<Expense>
    const d = data(db as EDb, tenant!)
    const amount = Math.round((Number(b.amount) || 0) * 100) / 100
    if (!b.category || !EXPENSE_CATS[b.category]) throw new ApiError(400, 'Choose what the money was spent on')
    if (amount <= 0) throw new ApiError(400, 'Enter the amount')
    if (!b.payee?.trim()) throw new ApiError(400, 'Who was paid?')
    if (!b.mode || !PAY_MODES[b.mode]) throw new ApiError(400, 'Choose how it was paid')
    if (!b.date || b.date > today()) throw new ApiError(400, 'The date cannot be in the future')
    // the principal (no custom role) approves on entry; office staff need approval above the limit
    const needsApproval = !!user.roleId && amount > d.limit
    const x: Expense = {
      id: `${tenant!.id}-exp-${Date.now().toString(36)}`, tenantId: tenant!.id, number: `EXP-${String(d.items.length + 1).padStart(4, '0')}`, date: b.date, category: b.category, amount,
      payee: b.payee.trim().slice(0, 80), mode: b.mode, billNo: b.billNo?.trim().slice(0, 40) || undefined, note: b.note?.trim().slice(0, 300) || undefined,
      status: needsApproval ? 'PENDING' : 'APPROVED', createdBy: user.name, createdAt: new Date().toISOString(), decidedBy: needsApproval ? undefined : user.name, decidedAt: needsApproval ? undefined : new Date().toISOString(),
    }
    ;(db as EDb).expenses!.push(x)
    audit(db, user, `Recorded expense ${x.number}: ${EXPENSE_CATS[x.category].label} · ${x.payee} · ${amount}${needsApproval ? ' (awaiting approval)' : ''}`, 'Expenses')
    persist()
    return x
  })),
  http.put('/api/expenses/settings', handle(async ({ request }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { budget?: Partial<Record<ExpenseCategory, number>>; limit?: number }
    const g = db as EDb
    data(g, tenant!)
    if (b.budget) g.expenseBudgets![tenant!.id] = Object.fromEntries(Object.entries(b.budget).filter(([c]) => c in EXPENSE_CATS).map(([c, v]) => [c, Math.max(0, Number(v) || 0)]))
    if (b.limit !== undefined) g.expenseLimit![tenant!.id] = Math.max(0, Number(b.limit) || 0)
    audit(db, user, 'Updated expense budgets and approval limit', 'Expenses')
    persist()
    return { ok: true }
  })),
  http.put('/api/expenses/:id', handle<{ id: string }>(async ({ request, params }) => {
    const { db, user, tenant } = auth(request)
    requireRole(user, 'INST_ADMIN')
    const b = (await request.json()) as { action: 'approve' | 'reject'; reason?: string }
    const x = data(db as EDb, tenant!).items.find((e) => e.id === params.id)
    if (!x) throw new ApiError(404, 'Expense not found')
    if (x.status !== 'PENDING') throw new ApiError(409, 'This expense has already been decided')
    if (x.createdBy === user.name && user.roleId) throw new ApiError(403, 'Someone else must approve an expense you recorded')
    if (b.action === 'reject' && !b.reason?.trim()) throw new ApiError(400, 'Give a reason for rejecting')
    x.status = b.action === 'approve' ? 'APPROVED' : 'REJECTED'
    x.decidedBy = user.name; x.decidedAt = new Date().toISOString(); x.reason = b.reason?.trim()
    audit(db, user, `${b.action === 'approve' ? 'Approved' : 'Rejected'} expense ${x.number} (${x.amount})`, 'Expenses')
    persist()
    return x
  })),
]
