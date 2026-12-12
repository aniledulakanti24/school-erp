// Expenditure management: day-to-day school spending with budgets and approvals.
export type ExpenseCategory = 'UTILITIES' | 'FUEL' | 'REPAIRS' | 'SUPPLIES' | 'HOUSEKEEPING' | 'EVENTS' | 'IT' | 'RENT' | 'BANK' | 'OTHER'
export const EXPENSE_CATS: Record<ExpenseCategory, { label: string; emoji: string; account: string; color: string }> = {
  UTILITIES: { label: 'Electricity & water', emoji: '⚡', account: '5400', color: '#f59e0b' },
  FUEL: { label: 'Bus fuel & transport', emoji: '⛽', account: '5100', color: '#ef4444' },
  REPAIRS: { label: 'Repairs & maintenance', emoji: '🔧', account: '5500', color: '#8b5cf6' },
  SUPPLIES: { label: 'Stationery & supplies', emoji: '✏️', account: '5100', color: '#3b82f6' },
  HOUSEKEEPING: { label: 'Housekeeping & security', emoji: '🧹', account: '5100', color: '#14b8a6' },
  EVENTS: { label: 'Events & functions', emoji: '🎉', account: '5100', color: '#ec4899' },
  IT: { label: 'Internet, IT & software', emoji: '💻', account: '5100', color: '#6366f1' },
  RENT: { label: 'Rent & lease', emoji: '🏢', account: '5100', color: '#64748b' },
  BANK: { label: 'Bank charges', emoji: '🏦', account: '5200', color: '#0ea5e9' },
  OTHER: { label: 'Other', emoji: '📦', account: '5100', color: '#a3a3a3' },
}
export type PayMode = 'CASH' | 'BANK' | 'UPI' | 'CHEQUE'
export const PAY_MODES: Record<PayMode, string> = { CASH: '💵 Cash', BANK: '🏦 Bank transfer', UPI: '📱 UPI', CHEQUE: '🧾 Cheque' }
export type ExpenseStatus = 'PENDING' | 'APPROVED' | 'REJECTED'
export interface Expense {
  id: string; tenantId: string; number: string; date: string; category: ExpenseCategory; amount: number; payee: string; mode: PayMode
  billNo?: string; note?: string; status: ExpenseStatus; createdBy: string; createdAt: string; decidedBy?: string; decidedAt?: string; reason?: string
}
