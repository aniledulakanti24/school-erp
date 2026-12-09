// Shared shapes for staff attendance, recruitment, appraisals and the asset register (mock API and pages).

export type StaffAttStatus = 'PRESENT' | 'LATE' | 'HALF_DAY' | 'ABSENT' | 'LEAVE'
export interface StaffAttendance { id: string; tenantId: string; staffId: string; date: string; status: StaffAttStatus; in?: string; out?: string; by: 'SELF' | 'ADMIN' | 'RFID' }
export const STAFF_ATT_LABEL: Record<StaffAttStatus, string> = { PRESENT: 'Present', LATE: 'Late', HALF_DAY: 'Half day', ABSENT: 'Absent', LEAVE: 'On leave' }

export type OpeningStatus = 'OPEN' | 'ON_HOLD' | 'CLOSED'
export interface JobOpening { id: string; tenantId: string; title: string; department: string; positions: number; type: 'Full-time' | 'Part-time' | 'Contract'; status: OpeningStatus; postedOn: string; closesOn: string; description: string }
export type CandidateStage = 'APPLIED' | 'SHORTLISTED' | 'INTERVIEW' | 'OFFERED' | 'HIRED' | 'REJECTED'
export const CANDIDATE_STAGES: CandidateStage[] = ['APPLIED', 'SHORTLISTED', 'INTERVIEW', 'OFFERED', 'HIRED']
export const CANDIDATE_LABEL: Record<CandidateStage, string> = { APPLIED: 'Applied', SHORTLISTED: 'Shortlisted', INTERVIEW: 'Interview', OFFERED: 'Offer made', HIRED: 'Hired', REJECTED: 'Not selected' }
export interface Candidate {
  id: string; tenantId: string; openingId: string; name: string; email: string; phone: string; experience: number; qualification: string
  source: 'Website' | 'Referral' | 'Job portal' | 'Walk-in' | 'Campus drive'; stage: CandidateStage; interviewOn?: string; rating?: number
  notes: { at: string; by: string; text: string }[]; appliedOn: string; staffId?: string
}

export type AppraisalStatus = 'NOT_STARTED' | 'SELF_REVIEW' | 'MANAGER_REVIEW' | 'COMPLETED'
export const APPRAISAL_LABEL: Record<AppraisalStatus, string> = { NOT_STARTED: 'Not started', SELF_REVIEW: 'Self review', MANAGER_REVIEW: 'With reviewer', COMPLETED: 'Completed' }
export interface AppraisalGoal { id: string; text: string; weight: number; self?: number; manager?: number }
export interface Appraisal { id: string; tenantId: string; staffId: string; cycle: string; status: AppraisalStatus; goals: AppraisalGoal[]; selfNote: string; managerNote: string; final?: number; updatedAt: string }
export const RATING_LABEL = ['', 'Needs support', 'Developing', 'Meets expectations', 'Exceeds expectations', 'Outstanding']

export type AssetCategory = 'Furniture' | 'IT & electronics' | 'Lab equipment' | 'Sports' | 'Vehicles' | 'Library & AV' | 'Other'
export const ASSET_CATEGORIES: AssetCategory[] = ['Furniture', 'IT & electronics', 'Lab equipment', 'Sports', 'Vehicles', 'Library & AV', 'Other']
export type AssetCondition = 'GOOD' | 'FAIR' | 'NEEDS_REPAIR' | 'DISPOSED'
export const CONDITION_LABEL: Record<AssetCondition, string> = { GOOD: 'Good', FAIR: 'Fair', NEEDS_REPAIR: 'Needs repair', DISPOSED: 'Disposed' }
export interface Asset {
  id: string; tenantId: string; tag: string; name: string; category: AssetCategory; location: string; condition: AssetCondition
  purchasedOn: string; cost: number; lifeYears: number; assignedTo?: string; vendor?: string; lastAudit?: string; notes?: string
}
/** Straight-line depreciation to zero over the asset’s useful life. */
export function bookValue(a: Pick<Asset, 'cost' | 'lifeYears' | 'purchasedOn' | 'condition'>, on = new Date()) {
  if (a.condition === 'DISPOSED') return 0
  const years = (on.getTime() - Date.parse(a.purchasedOn)) / (365.25 * 86400_000)
  return Math.max(0, Math.round(a.cost * (1 - years / Math.max(1, a.lifeYears))))
}

/** Personal HR details a staff member keeps up to date themselves (bank and ID are shown masked; HR changes them). */
export interface HrProfile {
  staffId: string; tenantId: string; dob?: string; bloodGroup?: string; gender?: 'Female' | 'Male' | 'Other'; address?: string
  emergencyName?: string; emergencyRelation?: string; emergencyPhone?: string
  bankName?: string; bankLast4?: string; idLabel?: string; idLast4?: string; updatedAt?: string
}
export const BLOOD_GROUPS = ['A+', 'A−', 'B+', 'B−', 'AB+', 'AB−', 'O+', 'O−']
