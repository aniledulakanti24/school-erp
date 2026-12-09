// Reference data for Phase 7: scholarship schemes, the skills taxonomy (NSQF / ESCO-style) and reading passages.
import type { ScholarshipScheme, Skill } from '@/types'

// Scheme rules are simplified for matching; always confirm on the official portal before applying.
export const SCHEMES: ScholarshipScheme[] = [
  { id: 'nsp-postmatric-sc', name: 'Post-Matric Scholarship for SC students', body: 'Ministry of Social Justice (NSP)', country: 'IN', levels: ['SENIOR_SECONDARY', 'UG', 'PG', 'PHD', 'DIPLOMA'], categories: ['SC'], incomeMax: 250000, amount: 'Full fees + maintenance allowance', deadline: '31 Oct', url: 'https://scholarships.gov.in' },
  { id: 'nsp-prematric-sc', name: 'Pre-Matric Scholarship for SC students (Class 9–10)', body: 'Ministry of Social Justice (NSP)', country: 'IN', levels: ['SECONDARY'], categories: ['SC'], incomeMax: 250000, amount: '₹3,500–7,000 a year', deadline: '31 Oct', url: 'https://scholarships.gov.in' },
  { id: 'nsp-st', name: 'Post-Matric Scholarship for ST students', body: 'Ministry of Tribal Affairs (NSP)', country: 'IN', levels: ['SENIOR_SECONDARY', 'UG', 'PG', 'PHD', 'DIPLOMA'], categories: ['ST'], incomeMax: 250000, amount: 'Full fees + maintenance allowance', deadline: '31 Oct', url: 'https://scholarships.gov.in' },
  { id: 'pm-yasasvi', name: 'PM YASASVI (OBC / EBC / DNT)', body: 'Ministry of Social Justice', country: 'IN', levels: ['SECONDARY', 'SENIOR_SECONDARY', 'UG', 'PG'], categories: ['OBC', 'EWS'], incomeMax: 250000, amount: 'Up to ₹1,25,000 a year', deadline: '31 Oct', url: 'https://yet.nta.ac.in' },
  { id: 'central-sector', name: 'Central Sector Scheme for College and University Students', body: 'Ministry of Education (NSP)', country: 'IN', levels: ['UG', 'PG'], incomeMax: 450000, minScore: 80, amount: '₹12,000–20,000 a year', deadline: '31 Oct', url: 'https://scholarships.gov.in' },
  { id: 'aicte-pragati', name: 'AICTE Pragati (girls in technical education)', body: 'AICTE', country: 'IN', levels: ['UG', 'DIPLOMA'], gender: 'F', incomeMax: 800000, amount: '₹50,000 a year', deadline: '31 Dec', url: 'https://www.aicte-india.org' },
  { id: 'aicte-saksham', name: 'AICTE Saksham (students with disabilities)', body: 'AICTE', country: 'IN', levels: ['UG', 'DIPLOMA'], disability: true, incomeMax: 800000, amount: '₹50,000 a year', deadline: '31 Dec', url: 'https://www.aicte-india.org' },
  { id: 'inspire-she', name: 'INSPIRE Scholarship for Higher Education (science)', body: 'DST', country: 'IN', levels: ['UG', 'PG'], minScore: 85, amount: '₹80,000 a year', deadline: '30 Nov', url: 'https://online-inspire.gov.in' },
  { id: 'ae-merit', name: 'Merit scholarship (top 10% of cohort)', body: 'Institution', country: 'AE', levels: ['UG', 'PG'], minScore: 85, amount: '25–50% tuition waiver', deadline: '30 Jun', url: '' },
  { id: 'ae-sibling', name: 'Sibling and GCC national discount', body: 'Institution', country: 'AE', levels: ['UG', 'PG', 'PHD'], categories: ['GCC NATIONAL'], amount: '10% tuition', deadline: 'Rolling', url: '' },
]

export const SKILLS: Skill[] = [
  { id: 'prog', name: 'Programming', group: 'TECHNICAL', framework: 'ESCO S5.1' },
  { id: 'python', name: 'Python', group: 'TECHNICAL', framework: 'ESCO S5.1.1' },
  { id: 'data', name: 'Data analysis', group: 'TECHNICAL', framework: 'ESCO S2.7' },
  { id: 'ml', name: 'Machine learning', group: 'TECHNICAL', framework: 'ESCO S5.1' },
  { id: 'systems', name: 'Operating & distributed systems', group: 'TECHNICAL', framework: 'NSQF L6' },
  { id: 'networks', name: 'Networking', group: 'TECHNICAL', framework: 'NSQF L6' },
  { id: 'db', name: 'Databases & SQL', group: 'TECHNICAL', framework: 'ESCO S5.1' },
  { id: 'electronics', name: 'Electronics & embedded', group: 'DOMAIN', framework: 'NSQF L6' },
  { id: 'mech', name: 'Mechanical design', group: 'DOMAIN', framework: 'NSQF L6' },
  { id: 'math', name: 'Mathematics', group: 'CORE', framework: 'NSQF L5' },
  { id: 'science', name: 'Scientific reasoning', group: 'CORE', framework: 'NSQF L5' },
  { id: 'comm', name: 'Communication', group: 'CORE', framework: 'ESCO T1' },
  { id: 'problem', name: 'Problem solving', group: 'CORE', framework: 'ESCO T2' },
  { id: 'teamwork', name: 'Teamwork', group: 'CORE', framework: 'ESCO T4' },
  { id: 'digital', name: 'Digital literacy', group: 'DIGITAL', framework: 'DigComp 2.2' },
  { id: 'business', name: 'Business & finance', group: 'DOMAIN', framework: 'ESCO S3' },
  { id: 'research', name: 'Research methods', group: 'CORE', framework: 'NSQF L8' },
]

// course name keyword → skills it builds
export const COURSE_SKILLS: [RegExp, string[]][] = [
  [/program|coding|computer|software|data structure|algorithm/i, ['prog', 'problem']],
  [/python/i, ['python', 'prog']],
  [/data|statistic|analytics/i, ['data', 'math']],
  [/machine learning|artificial|\bai\b|deep learning|neural/i, ['ml', 'data', 'python']],
  [/operating|distributed|systems|architecture|cloud/i, ['systems', 'prog']],
  [/network|communication systems/i, ['networks']],
  [/database|sql|dbms/i, ['db', 'data']],
  [/electron|circuit|signal|embedded|vlsi|digital logic/i, ['electronics', 'problem']],
  [/mechan|thermo|fluid|design|manufactur|cad/i, ['mech', 'problem']],
  [/math|calculus|algebra|discrete|probability/i, ['math', 'problem']],
  [/physics|chemistry|biology|science|environment/i, ['science']],
  [/english|language|communication|writing|hindi|arabic|french/i, ['comm']],
  [/project|lab|workshop|practical/i, ['teamwork', 'problem']],
  [/research|thesis|seminar|methodology/i, ['research', 'comm']],
  [/economics|management|finance|account|business/i, ['business']],
  [/ict|computer appl|it\b|information tech/i, ['digital']],
]
// job role keyword → required skills
export const ROLE_SKILLS: [RegExp, string[]][] = [
  [/backend|developer|software|systems engineer|digital/i, ['prog', 'db', 'systems', 'problem']],
  [/data|analyst/i, ['data', 'python', 'db', 'comm']],
  [/embedded|electronic/i, ['electronics', 'prog', 'problem']],
  [/research intern|research/i, ['research', 'science', 'math']],
  [/graduate engineer|trainee|mechanical/i, ['mech', 'problem', 'teamwork']],
  [/product/i, ['comm', 'business', 'problem', 'data']],
  [/consult/i, ['business', 'comm', 'data', 'problem']],
]
export const skillsFor = (name: string, rules: [RegExp, string[]][]) => [...new Set(rules.filter(([re]) => re.test(name)).flatMap(([, s]) => s))]

export const PASSAGES = [
  { id: 'en-g1-1', language: 'en', grade: 1, title: 'My cat', text: 'I have a cat. My cat is black. It likes milk. It sleeps on my bed. I love my cat.' },
  { id: 'en-g2-1', language: 'en', grade: 2, title: 'The rain', text: 'Dark clouds came over the village. The children ran inside. Soon big drops of rain fell on the roofs. The frogs began to sing. When the rain stopped, a rainbow came out and everyone ran outside to see it.' },
  { id: 'en-g3-1', language: 'en', grade: 3, title: 'The kind farmer', text: 'Ravi was a farmer who lived near a river. Every morning he walked to his field with his dog. One day he saw a bird with a hurt wing lying under a tree. He picked it up gently and took it home. He gave it water and grain. After a week the bird was strong again. Ravi opened his hands and the bird flew high into the sky.' },
  { id: 'hi-g2-1', language: 'hi', grade: 2, title: 'बारिश', text: 'आसमान में काले बादल छा गए। बच्चे घर के अंदर भागे। फिर बड़ी बड़ी बूंदें गिरने लगीं। मेंढक टर्र टर्र करने लगे। बारिश रुकी तो इंद्रधनुष निकल आया।' },
]
