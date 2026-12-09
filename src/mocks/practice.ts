// Builds a short practice set for one topic: generated maths questions where the topic allows it,
// otherwise multiple-choice questions from the school's question bank for that subject.
import type { BankQuestion } from '@/types'

type Q = { text: string; options: string[]; answer: number; explain: string }
const mk = (seed: number) => { let s = seed || 1; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff } }

function mcq(r: () => number, text: string, correct: number | string, wrong: (number | string)[], explain: string): Q {
  const opts = [...new Set([String(correct), ...wrong.map(String)])].slice(0, 4)
  while (opts.length < 4) opts.push(String(Number(correct) + opts.length * 3))
  const shuffled = [...opts].sort(() => r() - 0.5)
  return { text, options: shuffled, answer: shuffled.indexOf(String(correct)), explain }
}

function maths(topic: string, band: string, r: () => number): Q[] | null {
  const t = topic.toLowerCase()
  const n = (a: number, b: number) => a + Math.floor(r() * (b - a + 1))
  const big = band === 'PRIMARY' ? 1 : band === 'EARLY' ? 0 : 2
  const out: Q[] = []
  for (let i = 0; i < 5; i++) {
    if (/count|number names|more and less|place value|numbers and/.test(t)) {
      const x = n(big ? 100 : 3, big ? 9999 : 20); const d = String(x).length > 2 ? 10 ** Math.floor(r() * (String(x).length - 1)) : 1
      const digit = Math.floor(x / d) % 10
      out.push(big ? mcq(r, `What is the place value of ${digit} in ${x}?`, digit * d, [digit, digit * d * 10, digit * Math.max(1, d / 10)], `${digit} is in the ${d === 1 ? 'ones' : d === 10 ? 'tens' : d === 100 ? 'hundreds' : 'thousands'} place, so its value is ${digit * d}.`)
        : mcq(r, `Which number comes just after ${x}?`, x + 1, [x - 1, x + 2, x + 10], `Count on by one: ${x}, ${x + 1}.`))
    } else if (/addition|subtraction/.test(t)) {
      const a = n(big ? 120 : 5, big ? 950 : 50); const b = n(big ? 30 : 2, big ? 400 : 40); const sub = i % 2 === 1 && a > b
      out.push(sub ? mcq(r, `${a} − ${b} = ?`, a - b, [a - b + 10, a - b - 1, a + b], `Subtract ones, then tens, borrowing where needed: ${a} − ${b} = ${a - b}.`) : mcq(r, `${a} + ${b} = ?`, a + b, [a + b + 10, a + b - 1, a - b], `Add ones, then tens, carrying over: ${a} + ${b} = ${a + b}.`))
    } else if (/multiplication/.test(t)) {
      const a = n(2, 12); const b = n(2, big ? 15 : 10)
      out.push(mcq(r, `${a} × ${b} = ?`, a * b, [a * b + a, a * b - b, a + b], `${a} groups of ${b} make ${a * b}.`))
    } else if (/division/.test(t)) {
      const b = n(2, 12); const q = n(2, 12)
      out.push(mcq(r, `${b * q} ÷ ${b} = ?`, q, [q + 1, q - 1, b], `${b} × ${q} = ${b * q}, so ${b * q} ÷ ${b} = ${q}.`))
    } else if (/fraction/.test(t)) {
      const d = n(3, 9); const a = n(1, d - 1); const b = n(1, d - a)
      out.push(i % 2 ? mcq(r, `Which fraction is bigger: ${a}/${d} or ${a}/${d + 2}?`, `${a}/${d}`, [`${a}/${d + 2}`, 'They are equal', `${d}/${a}`], `With the same top number, the smaller bottom number gives bigger parts.`)
        : mcq(r, `${a}/${d} + ${b}/${d} = ?`, `${a + b}/${d}`, [`${a + b}/${d * 2}`, `${a * b}/${d}`, `${a}/${d + b}`], `Same denominator: add the numerators and keep ${d}.`))
    } else if (/decimal/.test(t)) {
      const a = n(11, 99) / 10; const b = n(11, 99) / 10
      out.push(mcq(r, `${a} + ${b} = ?`, Math.round((a + b) * 10) / 10, [Math.round((a + b + 1) * 10) / 10, Math.round((a + b) * 100) / 1000, Math.round((a - b) * 10) / 10], 'Line up the decimal points, then add.'))
    } else if (/percent/.test(t)) {
      const p = [10, 20, 25, 50, 75][n(0, 4)]; const x = n(2, 20) * 20
      out.push(mcq(r, `What is ${p}% of ${x}?`, (p * x) / 100, [(p * x) / 10, x - p, (p * x) / 100 + 10], `${p}% means ${p} out of 100: ${x} × ${p}/100 = ${(p * x) / 100}.`))
    } else if (/integer/.test(t)) {
      const a = n(-15, 15); const b = n(-15, 15)
      out.push(mcq(r, `(${a}) + (${b}) = ?`, a + b, [a - b, -(a + b) || 1, Math.abs(a) + Math.abs(b)], 'Same signs: add and keep the sign. Different signs: subtract and take the sign of the larger.'))
    } else if (/linear equation|equations|algebra/.test(t)) {
      const x = n(1, 12); const a = n(2, 9); const b = n(1, 20)
      out.push(mcq(r, `Solve: ${a}x + ${b} = ${a * x + b}`, x, [x + 1, x - 1, a + b], `Subtract ${b}: ${a}x = ${a * x}. Divide by ${a}: x = ${x}.`))
    } else if (/ratio|proportion/.test(t)) {
      const a = n(1, 5); const b = n(2, 7); const k = n(2, 6)
      out.push(mcq(r, `If ${a} : ${b} = ${a * k} : ?, find the missing number.`, b * k, [b + k, b * (k + 1), a * k], `Both terms are multiplied by ${k}: ${b} × ${k} = ${b * k}.`))
    } else if (/mensuration|measurement|surface|volume|area/.test(t)) {
      const l = n(3, 15); const w = n(2, 12)
      out.push(i % 2 ? mcq(r, `Perimeter of a rectangle ${l} cm by ${w} cm?`, 2 * (l + w), [l * w, l + w, 2 * l * w], `Perimeter = 2 × (length + breadth) = ${2 * (l + w)} cm.`) : mcq(r, `Area of a rectangle ${l} cm by ${w} cm (in cm²)?`, l * w, [2 * (l + w), l + w, l * w + l], `Area = length × breadth = ${l * w} cm².`))
    } else if (/money/.test(t)) {
      const p = n(12, 95); const g = [100, 200, 500][n(0, 2)]
      out.push(mcq(r, `You pay ₹${g} for something that costs ₹${p}. How much change?`, g - p, [g - p + 10, p, g + p], `Change = ₹${g} − ₹${p} = ₹${g - p}.`))
    } else if (/time/.test(t)) {
      const h = n(1, 10); const add = n(1, 3)
      out.push(mcq(r, `A class starts at ${h}:00 and lasts ${add} hour${add > 1 ? 's' : ''}. When does it end?`, `${h + add}:00`, [`${h + add + 1}:00`, `${h}:${add}0`, `${h - 1 + add}:00`], `${h} + ${add} = ${h + add}.`))
    } else if (/statistic|data handling|probability/.test(t)) {
      const v = [n(2, 9), n(2, 9), n(2, 9), n(2, 9)]; const s = v.reduce((x, y) => x + y, 0)
      out.push(mcq(r, `Find the mean of ${v.join(', ')}.`, s / 4, [s, s / 4 + 1, Math.max(...v)], `Mean = sum ÷ count = ${s} ÷ 4 = ${s / 4}.`))
    } else if (/angle|lines|triangle/.test(t)) {
      const a = n(30, 80); const b = n(30, 90 - Math.floor(a / 3))
      out.push(mcq(r, `Two angles of a triangle are ${a}° and ${b}°. The third angle is?`, 180 - a - b, [180 - a, 90 - b, a + b], `Angles of a triangle add to 180°: 180 − ${a} − ${b} = ${180 - a - b}°.`))
    } else if (/polynomial/.test(t)) {
      const a = n(1, 5); const x = n(1, 4)
      out.push(mcq(r, `If p(x) = x² + ${a}x, find p(${x}).`, x * x + a * x, [x * x, a * x, x * x + a], `p(${x}) = ${x}² + ${a}×${x} = ${x * x + a * x}.`))
    } else return null
  }
  return out
}

/** Five questions for one topic. Seeded so the same set comes back if generated twice in a row. */
export function buildPractice(courseName: string, topic: string, band: string, bank: BankQuestion[], seed: number, topicId?: string): { questions: Q[]; mixed: boolean } {
  const r = mk(seed)
  if (/math|number/i.test(courseName)) { const m = maths(topic, band, r); if (m) return { questions: m, mixed: false } }
  const pool = bank.filter((q) => q.type === 'MCQ' && q.options?.length && q.options.includes(q.answer))
  // questions teachers tagged to this exact topic come first
  const tagged = topicId ? pool.filter((q) => q.topicId === topicId) : []
  if (tagged.length >= 3) return { questions: [...tagged].sort(() => r() - 0.5).slice(0, 5).map((q) => ({ text: q.text, options: q.options!, answer: q.options!.indexOf(q.answer), explain: q.scheme || `The answer is ${q.answer}.` })), mixed: false }
  // prefer questions that mention the topic's own words (plants, tenses, electricity…)
  const words = topic.toLowerCase().replace(/\(.*\)/, '').split(/[^a-z]+/).filter((w) => w.length > 3 && !['around', 'their', 'with', 'from', 'basics', 'introduction'].includes(w)).map((w) => w.replace(/s$/, ''))
  const onTopic = pool.filter((q) => words.some((w) => `${q.text} ${q.unit} ${q.options?.join(' ')}`.toLowerCase().includes(w)))
  const mixed = onTopic.length < 3
  const picked = [...(mixed ? pool : onTopic)].sort(() => r() - 0.5).slice(0, 5)
  return { questions: picked.map((q) => ({ text: q.text, options: q.options!, answer: q.options!.indexOf(q.answer), explain: q.scheme || `The answer is ${q.answer}.` })), mixed }
}
