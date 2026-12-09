// Topic catalogue per subject and stage (CBSE / NCERT-aligned names), plus at-home tips for each subject.
// Shared by the mock server (topic scores, practice) and the UI.
import type { LevelCode } from '@/types'

export type Band = 'EARLY' | 'PRIMARY' | 'MIDDLE' | 'SECONDARY' | 'SENIOR'
export const bandOf = (level: LevelCode): Band =>
  level === 'PRE_PRIMARY' ? 'EARLY' : level === 'PRIMARY' ? 'PRIMARY' : level === 'MIDDLE' ? 'MIDDLE' : level === 'SECONDARY' ? 'SECONDARY' : 'SENIOR'

export type SubjectKey = 'MATH' | 'SCIENCE' | 'ENGLISH' | 'HINDI' | 'SST' | 'EVS' | 'COMPUTER' | 'SANSKRIT' | 'PHYSICS' | 'CHEMISTRY' | 'BIOLOGY' | 'ECONOMICS' | 'ACCOUNTS' | 'ARTS' | 'PE' | 'GENERAL'
export function subjectKey(name: string): SubjectKey {
  const n = name.toLowerCase()
  if (/math|number/.test(n)) return 'MATH'
  if (/physics/.test(n)) return 'PHYSICS'
  if (/chemistry/.test(n)) return 'CHEMISTRY'
  if (/biology/.test(n)) return 'BIOLOGY'
  if (/econom/.test(n)) return 'ECONOMICS'
  if (/account|business/.test(n)) return 'ACCOUNTS'
  if (/evs|my world|environment/.test(n)) return 'EVS'
  if (/science/.test(n) && !/social|computer/.test(n)) return 'SCIENCE'
  if (/social|history|geograph|civics|political/.test(n)) return 'SST'
  if (/english|story/.test(n)) return 'ENGLISH'
  if (/hindi/.test(n)) return 'HINDI'
  if (/sanskrit/.test(n)) return 'SANSKRIT'
  if (/computer|artificial|coding|informat/.test(n)) return 'COMPUTER'
  if (/art|music|dance|craft|play/.test(n)) return 'ARTS'
  if (/physical|sport|yoga|health/.test(n)) return 'PE'
  return 'GENERAL'
}

const T: Partial<Record<SubjectKey, Partial<Record<Band, string[]>>>> = {
  MATH: {
    EARLY: ['Counting 1–20', 'Number names', 'Shapes around us', 'Big and small', 'Patterns', 'More and less'],
    PRIMARY: ['Numbers and place value', 'Addition and subtraction', 'Multiplication', 'Division', 'Fractions', 'Measurement', 'Money', 'Time and calendar', 'Shapes and geometry', 'Data handling'],
    MIDDLE: ['Integers', 'Fractions and decimals', 'Algebraic expressions', 'Linear equations', 'Ratio and proportion', 'Percentage', 'Lines and angles', 'Triangles', 'Mensuration', 'Data handling'],
    SECONDARY: ['Number systems', 'Polynomials', 'Linear equations in two variables', 'Quadratic equations', 'Coordinate geometry', 'Triangles', 'Circles', 'Trigonometry', 'Surface areas and volumes', 'Statistics and probability'],
    SENIOR: ['Sets and functions', 'Trigonometric functions', 'Complex numbers', 'Sequences and series', 'Limits and derivatives', 'Matrices and determinants', 'Integrals', 'Probability'],
  },
  SCIENCE: {
    PRIMARY: ['Living and non-living', 'Plants', 'Animals', 'Human body', 'Food and health', 'Water', 'Air and weather', 'Light and shadows'],
    MIDDLE: ['Nutrition in plants', 'Nutrition in animals', 'Heat', 'Acids, bases and salts', 'Motion and time', 'Electric current', 'Light', 'Reproduction in plants', 'Forests and ecosystems', 'Water: a precious resource'],
    SECONDARY: ['Matter and its nature', 'Atoms and molecules', 'Chemical reactions', 'Acids, bases and salts', 'Life processes', 'Control and coordination', 'Heredity', 'Motion and force', 'Electricity', 'Light: reflection and refraction'],
  },
  EVS: {
    EARLY: ['My body', 'My family', 'Animals around us', 'Plants and flowers', 'Seasons', 'Keeping clean'],
    PRIMARY: ['Family and friends', 'Plants around us', 'Animals and birds', 'Food we eat', 'Water', 'Shelter', 'Travel and transport', 'Our environment'],
  },
  ENGLISH: {
    EARLY: ['Letter sounds (phonics)', 'Rhymes and songs', 'Listening to stories', 'Speaking in sentences', 'Pre-writing strokes'],
    PRIMARY: ['Reading aloud', 'Reading comprehension', 'Vocabulary', 'Grammar: nouns and verbs', 'Grammar: tenses', 'Sentence writing', 'Creative writing', 'Spelling', 'Speaking and listening'],
    MIDDLE: ['Reading comprehension', 'Vocabulary in context', 'Tenses', 'Active and passive voice', 'Reported speech', 'Letter writing', 'Paragraph and essay writing', 'Poetry appreciation', 'Prose and drama'],
    SECONDARY: ['Unseen passages', 'Grammar: modals and clauses', 'Formal letters', 'Analytical paragraphs', 'Literature: prose', 'Literature: poetry', 'Supplementary reader', 'Speaking and listening'],
    SENIOR: ['Reading comprehension', 'Note-making and summary', 'Notice and report writing', 'Letters and applications', 'Article and speech', 'Literature: prose', 'Literature: poetry'],
  },
  HINDI: {
    PRIMARY: ['पठन (Reading)', 'शब्द भंडार (Vocabulary)', 'मात्राएँ (Vowel signs)', 'व्याकरण (Grammar)', 'वाक्य रचना (Sentences)', 'कहानी लेखन (Story writing)'],
    MIDDLE: ['अपठित गद्यांश (Unseen passage)', 'व्याकरण: संज्ञा, सर्वनाम', 'व्याकरण: काल', 'पत्र लेखन (Letters)', 'निबंध (Essay)', 'कविता (Poetry)', 'गद्य पाठ (Prose)'],
    SECONDARY: ['अपठित गद्यांश', 'व्याकरण: वाच्य', 'व्याकरण: समास', 'रचनात्मक लेखन', 'पत्र लेखन', 'गद्य खंड', 'काव्य खंड'],
  },
  SANSKRIT: { MIDDLE: ['वर्णमाला (Alphabet)', 'शब्द रूप', 'धातु रूप', 'संधि', 'अनुवाद (Translation)', 'पाठ (Reading)'] },
  SST: {
    MIDDLE: ['History: medieval India', 'History: our past', 'Geography: maps and globes', 'Geography: resources', 'Civics: government', 'Civics: democracy', 'Map skills'],
    SECONDARY: ['History: nationalism in India', 'History: the world wars', 'Geography: resources and development', 'Geography: agriculture', 'Political science: power sharing', 'Political science: federalism', 'Economics: development', 'Economics: sectors of the economy', 'Map work'],
  },
  COMPUTER: { PRIMARY: ['Parts of a computer', 'Typing and keyboard', 'Paint and drawing', 'Internet safety'], MIDDLE: ['Word processing', 'Spreadsheets', 'Presentations', 'Coding with blocks', 'Internet safety'], SECONDARY: ['AI project cycle', 'Data and visualisation', 'Python basics', 'Computer vision', 'Ethics in AI'], SENIOR: ['Python programming', 'Data structures', 'Databases and SQL', 'Networks', 'Cyber safety'] },
  PHYSICS: { SENIOR: ['Units and measurement', 'Motion', 'Laws of motion', 'Work, energy and power', 'Gravitation', 'Thermodynamics', 'Electrostatics', 'Current electricity', 'Optics'] },
  CHEMISTRY: { SENIOR: ['Basic concepts', 'Atomic structure', 'Periodic table', 'Chemical bonding', 'Thermodynamics', 'Equilibrium', 'Organic chemistry basics', 'Hydrocarbons'] },
  BIOLOGY: { SENIOR: ['Cell: unit of life', 'Biomolecules', 'Plant physiology', 'Human physiology', 'Reproduction', 'Genetics', 'Evolution', 'Ecology'] },
  ECONOMICS: { SENIOR: ['Introduction to economics', 'Statistics for economics', 'Consumer behaviour', 'Production and costs', 'Market forms', 'National income', 'Money and banking'] },
  ACCOUNTS: { SENIOR: ['Basic accounting terms', 'Journal and ledger', 'Trial balance', 'Bank reconciliation', 'Depreciation', 'Financial statements', 'Partnership accounts'] },
  ARTS: { EARLY: ['Colouring', 'Clay and craft', 'Music and rhythm', 'Movement'], PRIMARY: ['Drawing', 'Colour and painting', 'Craft', 'Singing', 'Rhythm'], MIDDLE: ['Sketching', 'Painting', 'Craft and design', 'Vocal music', 'Instrumental music'] },
  PE: { PRIMARY: ['Running and agility', 'Ball skills', 'Balance', 'Team games', 'Yoga'], MIDDLE: ['Fitness', 'Athletics', 'Team sports', 'Yoga', 'Health and hygiene'], SECONDARY: ['Fitness', 'Sports skills', 'Yoga', 'Health and nutrition'] },
  GENERAL: { PRIMARY: ['Concepts', 'Application', 'Written work', 'Oral work'] },
}

export type Topic = { id: string; name: string; order: number }
const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Topics a course covers at this stage, in syllabus order. The id is stable for a course: `${courseId}:${slug}`. */
export function topicsFor(courseId: string, courseName: string, level: LevelCode): Topic[] {
  const k = subjectKey(courseName)
  const b = bandOf(level)
  const byBand = T[k] ?? T.GENERAL!
  const order: Band[] = [b, b === 'SENIOR' ? 'SECONDARY' : b === 'SECONDARY' ? 'MIDDLE' : b === 'MIDDLE' ? 'PRIMARY' : 'PRIMARY', 'MIDDLE', 'PRIMARY', 'EARLY']
  const list = order.map((x) => byBand[x]).find((x) => x?.length) ?? T.GENERAL!.PRIMARY!
  return list.map((name, i) => ({ id: `${courseId}:${slug(/\((.*)\)/.exec(name)?.[1] ?? name) || `t${i}`}`, name, order: i }))
}

/** Which slice of the syllabus each kind of test covers (fractions of the topic list, by order). */
export function coverage(kind: string, nth: number): [number, number] {
  if (kind === 'FINAL') return [0, 1]
  if (kind === 'MIDTERM') return [0, 0.7]
  return nth === 0 ? [0, 0.45] : [0.4, 0.85] // first or second periodic test
}

const TIPS: Partial<Record<SubjectKey, string[]>> = {
  MATH: ['Practise 5 {t} questions every day for a week; check answers together.', 'Use real objects at home (coins, measuring cups, a clock) to make {t} concrete.', 'Ask your child to explain one {t} problem to you aloud — teaching it shows real understanding.'],
  SCIENCE: ['Do a small kitchen experiment linked to {t} and talk about what happened and why.', 'Make a one-page diagram or mind map of {t} and stick it near the study table.', 'Watch a short video on {t} together, then ask three “why” questions.'],
  EVS: ['Go on a short walk and spot examples of {t}; let your child draw what they saw.', 'Talk about {t} at mealtimes using things at home.'],
  ENGLISH: ['Read together for 15 minutes daily; pause to ask questions about the story ({t}).', 'Keep a “new words” notebook: 3 words a day used in a sentence.', 'Let your child write a short diary entry each evening and read it back to you.'],
  HINDI: ['Read a short Hindi story or newspaper item together each day ({t}).', 'Play word games in Hindi at home — antonyms, rhymes, new words.'],
  SANSKRIT: ['Recite and write 5 words or forms a day for {t}; revise them on the weekend.'],
  SST: ['Use a map or atlas at home to locate places from {t}.', 'Make a timeline or flow chart of {t} together.', 'Connect {t} to today’s news and discuss it.'],
  COMPUTER: ['Spend 20 minutes on a guided {t} activity, then let your child show you what they made.'],
  ARTS: ['Give 20 minutes of free practice time for {t}; praise effort, not only results.'],
  PE: ['Play outdoors for 30 minutes daily — {t} improves with regular, fun practice.'],
}
export function tipsFor(courseName: string, topic: string): string[] {
  const list = TIPS[subjectKey(courseName)] ?? ['Revise {t} for 15 minutes a day and ask the teacher for extra practice material.']
  return list.slice(0, 2).map((x) => x.replace('{t}', topic.replace(/\s*\(.*\)/, '').toLowerCase()))
}

/** Plain-language band for a percentage, used everywhere so colours and words match. */
export const masteryBand = (p: number | null) => (p === null ? 'none' : p >= 75 ? 'strong' : p >= 50 ? 'developing' : 'needs-work')
export const BAND_LABEL = { strong: 'Strong', developing: 'Developing', 'needs-work': 'Needs work', none: 'Not assessed' } as const

/** Short label: drops a bracketed English gloss for English topics, keeps it for topics written in another script. */
export const topicLabel = (name: string) => (/[^\u0000-ɏ]/.test(name.replace(/\s*\(.*\)/, '')) ? name : name.replace(/\s*\(.*\)/, ''))
