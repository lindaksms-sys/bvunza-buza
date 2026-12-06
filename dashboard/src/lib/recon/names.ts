/** Payer names on statements are abbreviated, initialled or misspelt. These helpers score them against invoice customers. */

const STOP = new Set(['the', 'and', 'of', 'pvt', 'ltd', 'co', 'cc', 'inc', 't/a', 'ta', 'pl'])

/** Short forms seen on Zimbabwean bank narrations. */
const ABBREV: Record<string, string> = {
  byo: 'bulawayo',
  hre: 'harare',
  msv: 'masvingo',
  kdm: 'kadoma',
  gwe: 'gweru',
  kwe: 'kwekwe',
  chn: 'chinhoyi',
  bb: 'beitbridge',
  vfalls: 'victoria',
  chitown: 'chitungwiza',
  elec: 'electrical',
  plumb: 'plumbing',
  frght: 'freight',
  agnts: 'agents',
  bldg: 'building',
  eng: 'engineering',
  mfg: 'manufacturing',
  svcs: 'services',
  svc: 'services',
  sec: 'security',
  pharm: 'pharmacy',
  stat: 'stationers',
  fash: 'fashions',
  hw: 'hardware',
  rep: 'repairs',
  reps: 'repairs',
  motor: 'motor',
  gen: 'general',
  dlr: 'dealer',
  ctr: 'centre',
  cntr: 'centre',
  ctre: 'centre',
  bldrs: 'builders',
  sch: 'school',
  prod: 'produce',
  tmbr: 'timber',
  frt: 'freight',
  trdrs: 'traders',
  ins: 'insurance',
}

export function tokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9/]+/g, ' ')
    .split(' ')
    .map((t) => t.trim())
    .filter((t) => t && !STOP.has(t))
}

const skeleton = (s: string) => s[0] + s.slice(1).replace(/[aeiou]/g, '')

function levenshtein(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let left = i
    let diag = i - 1
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j]
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      const cur = Math.min(up + 1, left + 1, diag + cost)
      diag = up
      prev[j - 1] = left
      left = cur
    }
    prev[b.length] = left
  }
  return prev[b.length]
}

/** How well one payer token stands for one customer token, 0 to 1, with the reason. */
export function tokenMatch(a: string, b: string): { score: number; how: string } {
  if (a === b) return { score: 1, how: 'same word' }
  if (ABBREV[a] === b) return { score: 1, how: `${a} is short for ${b}` }
  if (b.startsWith(a) && a.length >= 3) return { score: 0.9, how: `${a} starts ${b}` }
  if (a.length >= 4 && skeleton(a) === skeleton(b)) return { score: 0.9, how: `${a} is ${b} without its vowels` }
  if (a.length === 1 && b[0] === a) return { score: 0.6, how: `initial ${a.toUpperCase()} for ${b}` }
  const d = levenshtein(a, b)
  if ((a.length >= 5 && d <= 1) || (a.length >= 8 && d <= 2)) return { score: 0.8, how: `${a} is a misspelling of ${b}` }
  return { score: 0, how: '' }
}

export type NameMatch = { score: number; hows: string[] }

/** Score a statement payer against an invoice customer: the share of the payer's words that find a home. */
export function nameMatch(payer: string, customer: string): NameMatch {
  const a = tokens(payer)
  const b = tokens(customer)
  if (!a.length || !b.length) return { score: 0, hows: [] }
  const used = new Set<number>()
  let total = 0
  const hows: string[] = []
  for (const ta of a) {
    let best = { score: 0, how: '', idx: -1 }
    b.forEach((tb, i) => {
      if (used.has(i)) return
      const m = tokenMatch(ta, tb)
      if (m.score > best.score) best = { ...m, idx: i }
    })
    if (best.idx >= 0) {
      used.add(best.idx)
      total += best.score
      hows.push(best.how)
    }
  }
  // A lone initial is weak evidence on its own.
  const score = total / a.length
  return { score, hows }
}

export const nameScore = (payer: string, customer: string) => nameMatch(payer, customer).score

/** Turn whatever the payer typed in the reference box into an invoice id, if one exists. */
export function invoiceIdFromReference(reference: string, ids: Set<string>): string | null {
  if (!reference) return null
  const nums = Array.from(reference.matchAll(/(?<!\d)(\d{4})(?!\d)/g), (m) => m[1])
  const candidates = nums.length > 1 ? nums.filter((n) => n !== '2026') : nums
  for (const n of candidates) {
    const id = `INV-2026-${n}`
    if (ids.has(id)) return id
  }
  return null
}

/** The key two payer spellings share when they are the same payer. */
export const payerKey = (payer: string) => tokens(payer).join(' ')
