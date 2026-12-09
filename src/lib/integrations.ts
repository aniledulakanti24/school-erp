// Integration marketplace catalogue. Each entry runs in sandbox mode in this demo build.
export type IntegrationCategory = 'Government & identity' | 'Payments' | 'Learning & meetings' | 'Messaging' | 'Research' | 'Credentials'

export interface IntegrationDef {
  id: string; name: string; category: IntegrationCategory; description: string
  regions: string[] // ISO country codes, or 'GLOBAL'
  for: ('SCHOOL' | 'COLLEGE' | 'UNIVERSITY')[]
  fields: { key: string; label: string; secret?: boolean }[]
  color: string
}

const ALL = ['SCHOOL', 'COLLEGE', 'UNIVERSITY'] as IntegrationDef['for']
const HE = ['COLLEGE', 'UNIVERSITY'] as IntegrationDef['for']

export const INTEGRATIONS: IntegrationDef[] = [
  { id: 'digilocker', name: 'DigiLocker', category: 'Government & identity', description: 'Push mark sheets, certificates and ID cards to learners’ DigiLocker as issued documents.', regions: ['IN'], for: ALL, fields: [{ key: 'orgId', label: 'Issuer org ID' }], color: '#1e40af' },
  { id: 'abc', name: 'Academic Bank of Credits', category: 'Government & identity', description: 'Deposit earned credits against APAAR / ABC IDs every term.', regions: ['IN'], for: HE, fields: [{ key: 'aisheCode', label: 'AISHE code' }], color: '#0f766e' },
  { id: 'udise', name: 'UDISE+ upload', category: 'Government & identity', description: 'Send the annual school data capture straight from the accreditation report.', regions: ['IN'], for: ['SCHOOL'], fields: [{ key: 'udiseCode', label: 'UDISE code' }], color: '#7c3aed' },
  { id: 'razorpay', name: 'Razorpay', category: 'Payments', description: 'UPI, cards and net-banking for fee collection, with automatic reconciliation.', regions: ['IN'], for: ALL, fields: [{ key: 'keyId', label: 'Key ID (test)' }], color: '#2563eb' },
  { id: 'stripe', name: 'Stripe', category: 'Payments', description: 'Cards, Apple Pay and local payment methods in 40+ countries.', regions: ['GLOBAL'], for: ALL, fields: [{ key: 'publishableKey', label: 'Publishable key (test)' }], color: '#635bff' },
  { id: 'zoom', name: 'Zoom', category: 'Learning & meetings', description: 'Create meeting links for live classes, PTMs and viva sessions.', regions: ['GLOBAL'], for: ALL, fields: [{ key: 'account', label: 'Account ID' }], color: '#2d8cff' },
  { id: 'microsoft-teams', name: 'Microsoft Teams', category: 'Learning & meetings', description: 'Class teams, meetings and SSO with Microsoft Entra ID.', regions: ['GLOBAL'], for: ALL, fields: [{ key: 'tenant', label: 'Entra tenant ID' }], color: '#5b5fc7' },
  { id: 'google-classroom', name: 'Google Classroom', category: 'Learning & meetings', description: 'Two-way roster and assignment sync with Google Workspace for Education.', regions: ['GLOBAL'], for: ALL, fields: [{ key: 'domain', label: 'Workspace domain' }], color: '#16a34a' },
  { id: 'lti', name: 'LTI 1.3 tools', category: 'Learning & meetings', description: 'Launch any LTI 1.3 tool (simulations, labs, proctoring) from a lesson.', regions: ['GLOBAL'], for: ALL, fields: [{ key: 'issuer', label: 'Platform issuer' }], color: '#ea580c' },
  { id: 'whatsapp', name: 'WhatsApp Business', category: 'Messaging', description: 'Attendance alerts, fee reminders and circulars on WhatsApp templates.', regions: ['GLOBAL'], for: ALL, fields: [{ key: 'phoneId', label: 'Phone number ID' }], color: '#16a34a' },
  { id: 'sms', name: 'SMS gateway (DLT)', category: 'Messaging', description: 'Transactional SMS with DLT-registered templates.', regions: ['IN'], for: ALL, fields: [{ key: 'entityId', label: 'DLT entity ID' }], color: '#64748b' },
  { id: 'orcid', name: 'ORCID', category: 'Research', description: 'Scholars connect their ORCID iD; publications sync to the doctoral record.', regions: ['GLOBAL'], for: HE, fields: [{ key: 'clientId', label: 'Client ID (sandbox)' }], color: '#a6ce39' },
  { id: 'shodhganga', name: 'Shodhganga', category: 'Research', description: 'Deposit awarded theses in INFLIBNET’s repository.', regions: ['IN'], for: HE, fields: [], color: '#b45309' },
  { id: 'europass', name: 'Europass', category: 'Credentials', description: 'Issue European Digital Credentials for Learning (EDC).', regions: ['GLOBAL'], for: HE, fields: [], color: '#1d4ed8' },
  { id: 'linkedin', name: 'LinkedIn certificates', category: 'Credentials', description: 'One-click “Add to profile” for verifiable badges and degrees.', regions: ['GLOBAL'], for: ALL, fields: [], color: '#0a66c2' },
]

export const integrationFits = (d: IntegrationDef, country: string, type: string) =>
  (d.regions.includes('GLOBAL') || d.regions.includes(country)) && d.for.includes(type as 'SCHOOL')
