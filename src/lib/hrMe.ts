import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { AppraisalStatus, HrProfile, StaffAttStatus } from '@/lib/peopleTypes'

/** Everything the My HR hub shows about the signed-in staff member. */
export type HrMe = {
  profile: { staffId: string; name: string; employeeNo: string; designation: string; department: string; qualification: string; email: string; phone: string; joinedOn: string; subjects: string[]; periods: number; teaches: string[]; classTeacherOf: string[]; reportsTo: { name: string; title: string } | null }
  personal: HrProfile
  attendance: { month: string; days: string[]; marks: Record<string, StaffAttStatus>; summary: { present: number; late: number; halfDay: number; absent: number; leave: number; workingDays: number; lop: number; pct: number | null }; streak: number; lateAfter: string }
  appraisal: { status: AppraisalStatus; final?: number; cycle: string; goals: number; selfRated: number } | null
  pay: { currency: string; monthlyGross: number; annualCtc: number; trend: { month: string; net: number }[]; ytdNet: number }
  holidays: { title: string; date: string; endDate?: string }[]
  nextLeave: { type: string; from: string; to: string; days: number } | null
}
export const useHrMe = () => useQuery({ queryKey: ['hr-me'], queryFn: () => api.get<HrMe>('/hr/me'), retry: false })
