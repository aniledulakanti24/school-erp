// Reference data for the foundational stage (NEP 2020 / NCF-FS 2022) and primary grades.
// Milestones and learning outcomes are written for this product in plain words, guided by NCF-FS and NCERT's
// grade-wise learning outcomes; codes are UnifiedTree's own, not official NCERT codes.
import type { DevDomain, NumeracyCheck } from '@/types'

export const DOMAINS: { id: DevDomain; label: string; hint: string }[] = [
  { id: 'PHYSICAL', label: 'Physical & motor', hint: 'Body control, fine motor, health habits' },
  { id: 'SOCIO_EMOTIONAL', label: 'Social-emotional & ethical', hint: 'Self, feelings, friends, sharing' },
  { id: 'LANGUAGE', label: 'Language & literacy', hint: 'Listening, speaking, early reading & writing' },
  { id: 'COGNITIVE', label: 'Cognitive', hint: 'Numbers, patterns, curiosity, problem solving' },
  { id: 'CULTURAL', label: 'Aesthetic & cultural', hint: 'Art, music, movement, stories' },
]

export type Band = '3-4' | '4-5' | '5-6' | '6-8'
export const BANDS: { id: Band; label: string }[] = [
  { id: '3-4', label: 'Age 3–4 (Nursery / Balvatika 1)' }, { id: '4-5', label: 'Age 4–5 (LKG / Balvatika 2)' },
  { id: '5-6', label: 'Age 5–6 (UKG / Balvatika 3)' }, { id: '6-8', label: 'Age 6–8 (Grades 1–2)' },
]
const M: Record<Band, Record<DevDomain, string[]>> = {
  '3-4': {
    PHYSICAL: ['Runs, jumps with both feet and climbs steps', 'Holds a crayon and scribbles circles', 'Washes hands with help'],
    SOCIO_EMOTIONAL: ['Separates from parent with little distress', 'Plays alongside other children', 'Names feelings like happy or sad'],
    LANGUAGE: ['Speaks in 3–4 word sentences', 'Listens to a short story', 'Recognises own name'],
    COGNITIVE: ['Sorts objects by colour', 'Counts up to 5 objects', 'Completes a 4-piece puzzle'],
    CULTURAL: ['Joins in rhymes and songs', 'Explores colours and clay', 'Moves to music'],
  },
  '4-5': {
    PHYSICAL: ['Hops on one foot', 'Cuts along a straight line with scissors', 'Dresses with little help'],
    SOCIO_EMOTIONAL: ['Takes turns in a group game', 'Follows class routines', 'Shows care for others'],
    LANGUAGE: ['Retells a familiar story', 'Recognises some letters and sounds', 'Asks “why” and “how” questions'],
    COGNITIVE: ['Counts up to 10 objects', 'Recognises basic shapes', 'Copies a simple pattern'],
    CULTURAL: ['Draws a person with body parts', 'Takes part in role play', 'Sings a song from memory'],
  },
  '5-6': {
    PHYSICAL: ['Catches and throws a ball', 'Holds a pencil correctly', 'Uses the toilet independently'],
    SOCIO_EMOTIONAL: ['Works with a partner on a task', 'Manages small disappointments', 'Says sorry and thank you'],
    LANGUAGE: ['Identifies letter sounds and blends simple words', 'Writes own name', 'Speaks in full sentences to the class'],
    COGNITIVE: ['Reads and writes numbers to 20', 'Adds two small groups of objects', 'Compares more / less, big / small'],
    CULTURAL: ['Makes a picture to tell a story', 'Claps a simple rhythm', 'Talks about local festivals'],
  },
  '6-8': {
    PHYSICAL: ['Skips and balances on a line', 'Writes letters of even size', 'Knows simple safety rules'],
    SOCIO_EMOTIONAL: ['Resolves small conflicts with words', 'Takes responsibility for own things', 'Includes others in play'],
    LANGUAGE: ['Reads a short passage with understanding', 'Writes 2–3 sentences on a topic', 'Answers questions about a story'],
    COGNITIVE: ['Adds and subtracts within 99', 'Tells time to the hour', 'Solves a simple word problem'],
    CULTURAL: ['Performs in a group song or dance', 'Uses craft materials creatively', 'Describes an artwork'],
  },
}
export const MILESTONES = (Object.keys(M) as Band[]).flatMap((band) => (Object.keys(M[band]) as DevDomain[]).flatMap((domain) => M[band][domain].map((text, i) => ({ id: `ms-${band}-${domain.slice(0, 3)}-${i}`, band, domain, text }))))
export const bandForAge = (years: number): Band => (years < 4 ? '3-4' : years < 5 ? '4-5' : years < 6 ? '5-6' : '6-8')

/** Vidya Pravesh: NCERT's 12-week play-based school-preparation module for Grade 1. */
export const VIDYA_PRAVESH = [
  'Getting to know my school', 'My family and me', 'My body', 'Sounds around us', 'Colours and shapes', 'Numbers in my world',
  'Stories and puppets', 'Plants and animals', 'Food we eat', 'Patterns and rhythms', 'Helping and sharing', 'Ready for Grade 1',
].map((theme, i) => ({ week: i + 1, theme, domains: DOMAINS.filter((_, j) => (i + j) % 2 === 0).map((d) => d.id) }))

/** Numeracy tasks modelled on ASER-style levels and NIPUN Bharat goals. Each task has 5 items. */
export const NUMERACY_TASKS = [
  { id: 'n19', label: 'Recognise numbers 1–9', example: '7 · 3 · 9 · 1 · 5' },
  { id: 'n1099', label: 'Recognise numbers 10–99', example: '34 · 71 · 58 · 26 · 90' },
  { id: 'add', label: 'Addition (2-digit, with carry)', example: '27 + 15' },
  { id: 'sub', label: 'Subtraction (2-digit, with borrow)', example: '52 − 27' },
  { id: 'multdiv', label: 'Multiplication / division (simple)', example: '6 × 4 · 24 ÷ 3' },
  { id: 'shapes', label: 'Shapes, patterns & measurement', example: 'Which is longer? Continue ●○●○…' },
]
export const NUM_LEVELS: { id: NumeracyCheck['level']; label: string }[] = [
  { id: 'BEGINNER', label: 'Beginner' }, { id: 'NUM_1_9', label: 'Numbers 1–9' }, { id: 'NUM_10_99', label: 'Numbers 10–99' },
  { id: 'ADDITION', label: 'Addition' }, { id: 'SUBTRACTION', label: 'Subtraction' }, { id: 'MULT_DIV', label: 'Multiplication & division' },
]
/** Highest level where at least 4 of 5 items are correct, climbing in order. */
export function numeracyLevel(scores: Record<string, number>): NumeracyCheck['level'] {
  const pass = (id: string) => (scores[id] ?? 0) >= 4
  if (!pass('n19')) return 'BEGINNER'
  if (!pass('n1099')) return 'NUM_1_9'
  if (!pass('add')) return 'NUM_10_99'
  if (!pass('sub')) return 'ADDITION'
  if (!pass('multdiv')) return 'SUBTRACTION'
  return 'MULT_DIV'
}
/** Level expected by the end of each grade under NIPUN Bharat (foundational numeracy by the end of Grade 3). */
export const NIPUN_TARGET: Record<number, NumeracyCheck['level']> = { 1: 'NUM_10_99', 2: 'SUBTRACTION', 3: 'MULT_DIV' }

const LO: Record<string, Record<number, string[]>> = {
  Mathematics: {
    1: ['Counts objects up to 20 and writes the number', 'Adds and subtracts within 9 using objects', 'Sorts objects by shape and size', 'Continues a simple pattern'],
    2: ['Reads and writes numbers up to 99', 'Adds and subtracts 2-digit numbers', 'Measures length with non-standard units', 'Recognises coins and notes'],
    3: ['Reads and writes numbers up to 999', 'Multiplies using repeated addition', 'Tells time to the hour and half hour', 'Reads a simple pictograph'],
    4: ['Multiplies 2- and 3-digit numbers', 'Uses fractions like half and quarter', 'Measures length, weight and capacity', 'Finds perimeter of simple shapes'],
    5: ['Works with numbers beyond 1000', 'Divides with and without remainder', 'Converts fractions to decimals', 'Finds area by counting squares'],
  },
  English: {
    1: ['Listens to and recites rhymes', 'Recognises letters and their sounds', 'Reads simple words', 'Writes own name and simple words'],
    2: ['Reads short sentences aloud', 'Answers questions about a story', 'Uses describing words', 'Writes 2–3 sentences'],
    3: ['Reads a short passage with understanding', 'Uses full stops and capital letters', 'Tells a story in own words', 'Writes a short paragraph'],
    4: ['Reads stories and finds the main idea', 'Uses tenses correctly in speech', 'Writes a short letter', 'Looks up words in a dictionary'],
    5: ['Reads silently and summarises', 'Uses linking words in writing', 'Writes a short composition', 'Takes part in a class discussion'],
  },
  EVS: {
    1: ['Names parts of the body and their use', 'Identifies family members and roles', 'Recognises common plants and animals', 'Follows simple hygiene habits'],
    2: ['Describes food from plants and animals', 'Identifies different kinds of houses', 'Observes weather changes', 'Practises road safety rules'],
    3: ['Groups animals by features', 'Describes sources of water', 'Reads simple maps of the classroom', 'Explains how food is cooked and shared'],
    4: ['Explains how families change over time', 'Describes water conservation', 'Identifies landmarks using directions', 'Observes and records plant growth'],
    5: ['Explains how seeds travel', 'Describes ways to keep food fresh', 'Reads and uses a simple map', 'Discusses fairness in sharing resources'],
  },
}
export const OUTCOMES = Object.entries(LO).flatMap(([subject, grades]) => Object.entries(grades).flatMap(([g, list]) => list.map((text, i) => ({ code: `${subject.slice(0, 3).toUpperCase()}-${g}.${i + 1}`, subject, grade: Number(g), text }))))
/** Which outcome subject a course name maps to (Maths, English, EVS/Science). */
export const outcomeSubject = (course: string) => (/math/i.test(course) ? 'Mathematics' : /english/i.test(course) ? 'English' : /evs|environment|science/i.test(course) ? 'EVS' : null)
/** Grade number from a section/grade code: LKG/UKG → 0, G3 / Grade 3 / 3-A → 3. */
export const gradeOf = (name: string) => { const m = name.match(/(\d+)/); return /lkg|ukg|nursery/i.test(name) || !m ? 0 : Number(m[1]) }
