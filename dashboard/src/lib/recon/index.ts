import { nameMatch } from './names'
import type { Sources } from './match'
import type { Invoice, Payment, Problem, Reconciliation } from './types'

export { reconcile, money } from './match'
export type * from './types'

const FUNCTIONS = `${import.meta.env.VITE_SUPABASE_URL as string}/functions/v1`

/** The challenge's four spreadsheets, bundled with the app. */
export async function loadSample(): Promise<Sources> {
  const get = async (f: string) => {
    const r = await fetch(`/recon/${f}`)
    if (!r.ok) throw new Error(`Couldn't load ${f}`)
    return r.text()
  }
  const [invoices, bank, mobile, rates] = await Promise.all([
    get('invoices.csv'),
    get('bank_statement.csv'),
    get('mobile_money_statement.csv'),
    get('zig_usd_rates.csv'),
  ])
  return { invoices, bank, mobile, rates }
}

export type Hit = { kind: 'invoice'; invoice: Invoice; score: number } | { kind: 'payment'; payment: Payment; score: number }

const numbersIn = (q: string) => Array.from(q.matchAll(/\d[\d,]*(?:\.\d+)?/g), (m) => parseFloat(m[0].replace(/,/g, ''))).filter((n) => Number.isFinite(n))
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.011, Math.abs(b) * 0.002)

/** Find invoices and payments by id, name, reference, description or amount. */
export function search(r: Reconciliation, query: string): Hit[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const nums = numbersIn(q)
  const words = q.replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter((w) => w.length >= 2)
  const hits: Hit[] = []
  for (const invoice of r.invoices) {
    let score = 0
    const id = invoice.id.toLowerCase()
    if (id === q || id.endsWith(q) || (q.length >= 3 && id.includes(q))) score += 3
    if (/^\d{4}$/.test(q) && id.endsWith(q)) score += 3
    if (nums.some((n) => near(n, invoice.amount) || near(n, invoice.usd) || near(n, invoice.outstanding))) score += 2.5
    const nm = nameMatch(q, invoice.customer).score
    if (nm >= 0.5) score += nm
    if (words.some((w) => invoice.description.toLowerCase().includes(w))) score += 0.4
    if (score > 0) hits.push({ kind: 'invoice', invoice, score })
  }
  for (const payment of r.payments) {
    let score = 0
    const id = payment.id.toLowerCase()
    if (id === q || id.endsWith(q) || (q.length >= 3 && id.includes(q))) score += 3
    if (nums.some((n) => near(n, payment.amount) || near(n, payment.usd))) score += 2.5
    const nm = nameMatch(q, payment.payer).score
    if (nm >= 0.5) score += nm
    if (payment.reference && q.length >= 3 && payment.reference.toLowerCase().includes(q)) score += 1.5
    if (words.some((w) => payment.description.toLowerCase().includes(w))) score += 0.4
    if (score > 0) hits.push({ kind: 'payment', payment, score })
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, 30)
}

/** The slice of the reconciliation a question is about, small enough to send to the model. */
export function contextFor(r: Reconciliation, question: string) {
  // A question is searched term by term: record ids, amounts and names each find their own records.
  const q = question.toLowerCase()
  const terms = new Set<string>()
  for (const m of q.matchAll(/(?:inv[-\s]?(?:2026[-\s]?)?\d{4}|[bm]-?\d{4}|(?<![\d.])\d{4}(?![\d.]))/g)) terms.add(m[0].replace(/^([bm])(\d)/, '$1-$2'))
  for (const m of q.matchAll(/\d[\d,]*\.\d{2}/g)) terms.add(m[0])
  const stop = new Set(['what', 'which', 'did', 'does', 'why', 'how', 'much', 'and', 'the', 'for', 'pay', 'paid', 'show', 'tell', 'with', 'was', 'were', 'are', 'that', 'this', 'has', 'have', 'invoice', 'invoices', 'payment', 'payments', 'from', 'who', 'who', 'any', 'all', 'still', 'total', 'money', 'list', 'about', 'their', 'they', 'them'])
  for (const w of q.replace(/[^a-z0-9' ]+/g, ' ').split(' ')) if (w.length >= 3 && !stop.has(w) && !/^\d+$/.test(w)) terms.add(w)
  terms.add(question)
  const scores = new Map<string, { hit: Hit; score: number }>()
  for (const t of terms) {
    for (const h of search(r, t).slice(0, 8)) {
      const key = h.kind === 'invoice' ? h.invoice.id : h.payment.id
      const cur = scores.get(key)
      if (!cur || cur.score < h.score) scores.set(key, { hit: h, score: h.score })
    }
  }
  const picked = Array.from(scores.values())
    .sort((a, b) => b.score - a.score)
    .map((x) => x.hit)
  const invoices = new Map<string, Invoice>()
  const payments = new Map<string, Payment>()
  for (const h of picked.slice(0, 16)) {
    if (h.kind === 'invoice') invoices.set(h.invoice.id, h.invoice)
    else payments.set(h.payment.id, h.payment)
  }
  // Pull in whatever the picked records are linked to, so the model sees both sides.
  for (const inv of Array.from(invoices.values())) for (const a of inv.payments) payments.set(a.paymentId, r.payments.find((p) => p.id === a.paymentId)!)
  for (const p of Array.from(payments.values())) {
    for (const a of p.allocations) invoices.set(a.invoiceId, r.invoices.find((i) => i.id === a.invoiceId)!)
    if (p.reversesPaymentId) payments.set(p.reversesPaymentId, r.payments.find((q) => q.id === p.reversesPaymentId)!)
    if (p.duplicateOf) payments.set(p.duplicateOf, r.payments.find((q) => q.id === p.duplicateOf)!)
  }
  const slim = (i: Invoice) => ({
    id: i.id,
    date: i.date,
    due: i.dueDate,
    customer: i.customer,
    description: i.description,
    currency: i.currency,
    amount: i.amount,
    paid: i.paid,
    outstanding: i.outstanding,
    status: i.status,
    overdue: i.overdue,
    flags: i.flags,
    payments: i.payments.map((a) => ({ paymentId: a.paymentId, amount: a.amount, confidence: a.confidence, why: a.reasons })),
    why: i.reasons,
  })
  const slimP = (p: Payment) => ({
    id: p.id,
    source: p.source,
    date: p.date,
    payer: p.payer,
    description: p.description,
    reference: p.reference,
    currency: p.currency,
    amount: p.amount,
    usd: p.usd,
    rate: p.rate,
    direction: p.direction,
    kind: p.kind,
    flags: p.flags,
    invoices: p.allocations.map((a) => ({ invoiceId: a.invoiceId, amount: a.amount, confidence: a.confidence, why: a.reasons })),
    reverses: p.reversesPaymentId,
    duplicateOf: p.duplicateOf,
    why: p.reasons,
  })
  const problems = r.problems.map((p: Problem) => ({ kind: p.kind, id: p.id, title: p.title, amount: p.amountText, usd: p.usd, date: p.date, why: p.reasons }))
  return {
    asOf: r.summary.asOf,
    summary: r.summary,
    rule: 'Payments were matched by invoice reference first (any spelling), then by amount, date and payer name; ZiG converted at the day rate; split payments summed; same payer, same amount within 10 days flagged as duplicates; reversals undo their payment; fees and outgoing transfers are never customer money.',
    payerAliases: r.aliases,
    records: { invoices: Array.from(invoices.values()).map(slim), payments: Array.from(payments.values()).map(slimP) },
    problems,
    counts: { invoices: r.invoices.length, payments: r.payments.length },
  }
}

export type Answer = { answer: string; model?: string; error?: string }

/** Ask CAIMEX, through the edge function that holds the key, about this reconciliation. */
export async function askReconciliation(question: string, context: unknown): Promise<Answer> {
  const res = await fetch(`${FUNCTIONS}/reconcile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, context }),
  })
  const body = (await res.json().catch(() => ({}))) as Partial<Answer>
  if (!res.ok) throw new Error(body.error ?? `The AI service returned ${res.status}`)
  return body as Answer
}
