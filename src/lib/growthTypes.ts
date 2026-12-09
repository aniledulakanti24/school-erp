// Marketing campaigns and workflow automation (shared by the mock API and pages).
import type { ModuleId } from './permissions'

export type Channel = 'WHATSAPP' | 'SMS' | 'EMAIL' | 'SOCIAL' | 'PRINT' | 'EVENT' | 'REFERRAL'
export const CHANNELS: Record<Channel, { label: string; emoji: string; direct: boolean; hint: string }> = {
  WHATSAPP: { label: 'WhatsApp', emoji: '💬', direct: true, hint: 'Message enquiries or parents directly' },
  SMS: { label: 'SMS', emoji: '📱', direct: true, hint: 'Short text to any phone' },
  EMAIL: { label: 'Email', emoji: '✉️', direct: true, hint: 'Newsletters and detailed updates' },
  SOCIAL: { label: 'Social media', emoji: '📸', direct: false, hint: 'Instagram / Facebook posts and ads' },
  PRINT: { label: 'Print & outdoor', emoji: '📰', direct: false, hint: 'Newspaper inserts, hoardings, flyers' },
  EVENT: { label: 'Open day / event', emoji: '🎪', direct: false, hint: 'Campus tours, fairs, workshops' },
  REFERRAL: { label: 'Referral drive', emoji: '🤝', direct: true, hint: 'Ask current parents to refer friends' },
}
export type Audience = 'ENQUIRIES' | 'PARENTS' | 'ALUMNI' | 'PUBLIC'
export const AUDIENCES: Record<Audience, { label: string; emoji: string; hint: string }> = {
  ENQUIRIES: { label: 'Open enquiries', emoji: '🙋', hint: 'Families who enquired but have not enrolled' },
  PARENTS: { label: 'Current parents', emoji: '👪', hint: 'Every guardian with a child in school' },
  ALUMNI: { label: 'Alumni', emoji: '🎓', hint: 'Former students' },
  PUBLIC: { label: 'General public', emoji: '🌍', hint: 'Ads, print and events — reach is estimated' },
}
export type CampaignStatus = 'DRAFT' | 'SCHEDULED' | 'RUNNING' | 'PAUSED' | 'COMPLETED'
export const CAMPAIGN_STATUS: Record<CampaignStatus, string> = { DRAFT: 'Draft', SCHEDULED: 'Scheduled', RUNNING: 'Running', PAUSED: 'Paused', COMPLETED: 'Completed' }
export interface CampaignStats { reached: number; delivered: number; engaged: number; leads: number; admissions: number }
export interface Campaign {
  id: string; tenantId: string; name: string; goal: string; channel: Channel; audience: Audience; status: CampaignStatus
  startOn: string; endOn: string; budget: number; spent: number; subject?: string; message: string; code: string
  stats: CampaignStats; createdAt: string; createdBy: string
}

export type Trigger = 'NEW_ENQUIRY' | 'FOLLOW_UP_DUE' | 'OFFER_MADE' | 'FEE_OVERDUE' | 'STUDENT_ABSENT' | 'STAFF_NOT_IN' | 'BIRTHDAY_STUDENT' | 'BIRTHDAY_STAFF' | 'BOOK_OVERDUE' | 'LEAVE_PENDING'
export const TRIGGERS: Record<Trigger, { label: string; emoji: string; area: string; when: string; param?: { label: string; unit: string; default: number } }> = {
  NEW_ENQUIRY: { label: 'A new enquiry comes in', emoji: '🙋', area: 'Admissions', when: 'Instantly', param: { label: 'Look back', unit: 'days', default: 2 } },
  FOLLOW_UP_DUE: { label: 'A lead’s follow-up is due', emoji: '📞', area: 'Admissions', when: 'Every morning, 8:00' },
  OFFER_MADE: { label: 'An admission offer is made', emoji: '📨', area: 'Admissions', when: 'Instantly', param: { label: 'Within the last', unit: 'days', default: 7 } },
  FEE_OVERDUE: { label: 'A fee is overdue', emoji: '💳', area: 'Fees', when: 'Every morning, 9:00', param: { label: 'Overdue by at least', unit: 'days', default: 7 } },
  STUDENT_ABSENT: { label: 'A student is marked absent', emoji: '🚫', area: 'Attendance', when: 'When the register is saved' },
  STAFF_NOT_IN: { label: 'A staff member hasn’t punched in', emoji: '⏰', area: 'HR', when: 'Working days, 9:00' },
  BIRTHDAY_STUDENT: { label: 'It’s a student’s birthday', emoji: '🎂', area: 'Engagement', when: 'Every morning, 7:00' },
  BIRTHDAY_STAFF: { label: 'It’s a staff member’s birthday', emoji: '🎉', area: 'Engagement', when: 'Every morning, 7:00' },
  BOOK_OVERDUE: { label: 'A library book is overdue', emoji: '📚', area: 'Library', when: 'Every morning, 8:00', param: { label: 'Overdue by at least', unit: 'days', default: 3 } },
  LEAVE_PENDING: { label: 'A leave request is waiting', emoji: '🌴', area: 'HR', when: 'Every morning, 10:00', param: { label: 'Waiting at least', unit: 'days', default: 1 } },
}
export type ActionKind = 'NOTIFY_GUARDIAN' | 'NOTIFY_PERSON' | 'NOTIFY_ADMIN' | 'ASSIGN_COUNSELLOR' | 'SCHEDULE_FOLLOW_UP' | 'ADD_LATE_FEE'
export const ACTIONS: Record<ActionKind, { label: string; emoji: string; needsMessage?: boolean; days?: boolean; amount?: boolean; triggers?: Trigger[] }> = {
  NOTIFY_GUARDIAN: { label: 'Message the parent', emoji: '👪', needsMessage: true, triggers: ['NEW_ENQUIRY', 'FOLLOW_UP_DUE', 'OFFER_MADE', 'FEE_OVERDUE', 'STUDENT_ABSENT', 'BIRTHDAY_STUDENT', 'BOOK_OVERDUE'] },
  NOTIFY_PERSON: { label: 'Message the staff member', emoji: '🧑‍🏫', needsMessage: true, triggers: ['STAFF_NOT_IN', 'BIRTHDAY_STAFF', 'BOOK_OVERDUE', 'LEAVE_PENDING'] },
  NOTIFY_ADMIN: { label: 'Alert the office / principal', emoji: '🔔', needsMessage: true },
  ASSIGN_COUNSELLOR: { label: 'Assign a counsellor (round robin)', emoji: '🧭', triggers: ['NEW_ENQUIRY', 'FOLLOW_UP_DUE'] },
  SCHEDULE_FOLLOW_UP: { label: 'Plan a follow-up call', emoji: '🗓️', days: true, triggers: ['NEW_ENQUIRY', 'FOLLOW_UP_DUE', 'OFFER_MADE'] },
  ADD_LATE_FEE: { label: 'Add a late fee (once)', emoji: '➕', amount: true, triggers: ['FEE_OVERDUE'] },
}
export type MsgChannel = 'WHATSAPP' | 'SMS' | 'EMAIL' | 'APP'
export interface AutoAction { kind: ActionKind; channel?: MsgChannel; message?: string; days?: number; amount?: number }
export interface AutomationRule { id: string; tenantId: string; name: string; trigger: Trigger; param?: number; enabled: boolean; actions: AutoAction[]; runs: number; actionsDone: number; lastRun?: string; createdAt: string; recipe?: string }
export interface AutomationRun { id: string; tenantId: string; ruleId: string; ruleName: string; at: string; dryRun: boolean; matched: number; actions: number; lines: string[]; preview?: string }
export const VARIABLES = ['{parent}', '{student}', '{name}', '{school}', '{amount}', '{due}', '{class}', '{date}']
/** The permission module whose data each trigger reads and changes: a role needs it to see (view) or set up and run (manage) that automation. */
export const TRIGGER_MODULE: Record<Trigger, ModuleId> = {
  NEW_ENQUIRY: 'admissions', FOLLOW_UP_DUE: 'admissions', OFFER_MADE: 'admissions', FEE_OVERDUE: 'fees', STUDENT_ABSENT: 'attendance',
  STAFF_NOT_IN: 'hr', BIRTHDAY_STUDENT: 'learners', BIRTHDAY_STAFF: 'hr', BOOK_OVERDUE: 'library', LEAVE_PENDING: 'hr',
}
