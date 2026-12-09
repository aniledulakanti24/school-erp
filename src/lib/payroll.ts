// Payroll rules by country. Simplified but structurally faithful; every line is labelled so payslips explain themselves.
// India (FY 2025-26 new tax regime): PF 12% on wages capped at ₹15,000, ESI 0.75% / 3.25% when gross ≤ ₹21,000,
// Professional Tax ₹200, TDS on projected annual income after ₹75,000 standard deduction with the §87A rebate up to ₹12 lakh, 4% cess.
// UAE: no personal income tax; end-of-service gratuity accrues at 21 days’ basic per year (first 5 years).
import type { LeaveType, Payslip, SalaryStructure } from '@/types'

const r2 = (n: number) => Math.round(n * 100) / 100

export const LEAVE_ENTITLEMENT: Record<string, Partial<Record<LeaveType, number>>> = {
  IN: { CASUAL: 12, SICK: 10, EARNED: 15, DUTY: 10 },
  AE: { EARNED: 30, SICK: 15, DUTY: 10 },
  DEFAULT: { EARNED: 20, SICK: 10, DUTY: 10 },
}
export const LEAVE_LABEL: Record<LeaveType, string> = { CASUAL: 'Casual leave', SICK: 'Sick leave', EARNED: 'Earned / annual leave', DUTY: 'On duty (exam, conference)', UNPAID: 'Leave without pay' }

function indiaAnnualTax(annualGross: number) {
  const taxable = Math.max(0, annualGross - 75000)
  if (taxable <= 1200000) return 0 // §87A rebate
  const slabs: [number, number][] = [[400000, 0], [800000, 0.05], [1200000, 0.1], [1600000, 0.15], [2000000, 0.2], [2400000, 0.25], [Infinity, 0.3]]
  let tax = 0
  let prev = 0
  for (const [upto, rate] of slabs) {
    if (taxable > prev) tax += (Math.min(taxable, upto) - prev) * rate
    prev = upto
  }
  return tax * 1.04
}

export function computePayslip(s: SalaryStructure, country: string, workingDays: number, lopDays: number): Payslip {
  const factor = workingDays ? Math.max(0, (workingDays - lopDays) / workingDays) : 1
  const basic = r2(s.basic * factor)
  const hra = r2(s.basic * (s.hraPct / 100) * factor)
  const da = r2(s.basic * (s.daPct / 100) * factor)
  const special = r2(s.special * factor)
  const earnings = [{ label: 'Basic', amount: basic }, ...(hra ? [{ label: 'House rent allowance', amount: hra }] : []), ...(da ? [{ label: 'Dearness allowance', amount: da }] : []), ...(special ? [{ label: country === 'AE' ? 'Housing & transport allowance' : 'Special allowance', amount: special }] : [])]
  const gross = r2(earnings.reduce((a, e) => a + e.amount, 0))
  const deductions: { label: string; amount: number }[] = []
  const employer: { label: string; amount: number }[] = []
  if (country === 'IN') {
    const pfWage = Math.min(basic + da, 15000)
    deductions.push({ label: 'Provident Fund (12%)', amount: r2(pfWage * 0.12) })
    employer.push({ label: 'Employer PF + EPS (12%)', amount: r2(pfWage * 0.12) })
    if (gross <= 21000) {
      deductions.push({ label: 'ESI (0.75%)', amount: r2(gross * 0.0075) })
      employer.push({ label: 'Employer ESI (3.25%)', amount: r2(gross * 0.0325) })
    }
    if (gross >= 25000) deductions.push({ label: 'Professional Tax', amount: 200 })
    const tds = indiaAnnualTax((s.basic * (1 + s.hraPct / 100 + s.daPct / 100) + s.special) * 12) / 12
    if (tds > 0) deductions.push({ label: 'Income tax (TDS, new regime)', amount: r2(tds) })
  } else if (country === 'AE') {
    employer.push({ label: 'End-of-service gratuity accrual', amount: r2((s.basic / 30) * 21 / 12) })
  }
  if (lopDays > 0) deductions.unshift({ label: `Loss of pay (${lopDays} day${lopDays > 1 ? 's' : ''}) — already applied to earnings`, amount: 0 })
  const net = r2(gross - deductions.reduce((a, d) => a + d.amount, 0))
  return { staffId: s.staffId, earnings, deductions, employer, gross, net, lopDays, workingDays }
}

export function workingDaysIn(month: string, weekDays: number[]) {
  const [y, m] = month.split('-').map(Number)
  const days = new Date(y, m, 0).getDate()
  let n = 0
  for (let d = 1; d <= days; d++) {
    const wd = ((new Date(y, m - 1, d).getDay() + 6) % 7) + 1
    if (weekDays.includes(wd)) n++
  }
  return n
}

export const HPC_DOMAINS: { id: import('@/types').HpcDomain; name: string; prompt: string; kid: string }[] = [
  { id: 'PHYSICAL', name: 'Physical development', prompt: 'Fitness, motor skills, health habits, sport participation', kid: 'I play, run and stay healthy' },
  { id: 'SOCIO_EMOTIONAL', name: 'Socio-emotional', prompt: 'Empathy, teamwork, self-regulation, respect for others', kid: 'I share and help my friends' },
  { id: 'COGNITIVE', name: 'Cognitive / numeracy', prompt: 'Reasoning, problem-solving, numeracy, curiosity', kid: 'I solve puzzles and count well' },
  { id: 'LANGUAGE', name: 'Language & literacy', prompt: 'Reading with understanding, speaking, writing in two or more languages', kid: 'I read and tell stories' },
  { id: 'AESTHETIC', name: 'Aesthetic & cultural', prompt: 'Art, music, dance, appreciation of culture', kid: 'I draw, sing and dance' },
  { id: 'LEARNING_HABITS', name: 'Positive learning habits', prompt: 'Attention, persistence, curiosity, completing work on time', kid: 'I listen and finish my work' },
]
export const HPC_LEVELS: { id: import('@/types').HpcLevel; name: string; description: string }[] = [
  { id: 'BEGINNER', name: 'Beginner', description: 'Needs support to show the skill' },
  { id: 'PROFICIENT', name: 'Proficient', description: 'Shows the skill independently most of the time' },
  { id: 'ADVANCED', name: 'Advanced', description: 'Shows the skill confidently and helps others' },
]
