import { parseCsv } from './csv'
import { invoiceIdFromReference, nameMatch, payerKey } from './names'
import type { Allocation, Currency, Invoice, Payment, Problem, Reconciliation, Summary } from './types'

export type Sources = { invoices: string; bank: string; mobile: string; rates: string }

const round2 = (n: number) => Math.round(n * 100) / 100
export const money = (n: number, c: Currency) =>
  `${c === 'USD' ? '$' : ''}${Math.abs(n).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${c === 'ZiG' ? ' ZiG' : ''}`
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)
const asCurrency = (s: string): Currency => (/zig|zwg/i.test(s) ? 'ZiG' : 'USD')
const num = (s: string) => {
  const n = parseFloat((s || '').replace(/[^0-9.-]/g, ''))
  return Number.isFinite(n) ? n : 0
}

/** The ZiG per USD rate on a date, or the nearest earlier day's. */
function rateOn(rates: Record<string, number>, date: string): number {
  if (rates[date]) return rates[date]
  const earlier = Object.keys(rates)
    .filter((d) => d <= date)
    .sort()
  if (earlier.length) return rates[earlier[earlier.length - 1]]
  const all = Object.keys(rates).sort()
  return all.length ? rates[all[0]] : 1
}

const toUsd = (amount: number, currency: Currency, rate: number) => (currency === 'USD' ? amount : amount / rate)

/** Express an amount in the payment's currency as the invoice's, at the payment day's rate. */
function toInvoiceCurrency(amount: number, p: Payment, inv: Invoice): number {
  if (p.currency === inv.currency) return amount
  return inv.currency === 'USD' ? amount / p.rate : amount * p.rate
}
/** The other way: what the invoice still needs, in the payment's currency. */
function toPaymentCurrency(amount: number, p: Payment, inv: Invoice): number {
  if (p.currency === inv.currency) return amount
  return p.currency === 'USD' ? amount / p.rate : amount * p.rate
}

/** Converted amounts land within a day's rate drift; same-currency amounts must be exact. */
function amountFits(paid: number, target: number, sameCurrency: boolean): boolean {
  if (sameCurrency) return Math.abs(paid - target) <= 0.011
  return Math.abs(paid - target) <= Math.max(0.6, Math.abs(target) * 0.015)
}

/** The invoice figure a payment settles exactly, if any: what's still owed, or the whole invoice. */
function fitTarget(p: Payment, inv: Invoice): number | null {
  const value = toInvoiceCurrency(p.amount, p, inv)
  const same = p.currency === inv.currency
  if (amountFits(value, inv.outstanding, same)) return inv.outstanding
  if (amountFits(value, inv.amount, same)) return inv.amount
  return null
}

function convertReason(p: Payment, inv: Invoice, value: number): string | null {
  if (p.currency === inv.currency) return null
  return `${money(p.amount, p.currency)} at ${p.rate.toFixed(4)} ZiG/USD on ${p.date} is ${money(value, inv.currency)}`
}

function loadInvoices(csv: string, rates: Record<string, number>): Invoice[] {
  return parseCsv(csv)
    .filter((r) => r.invoice_id)
    .map((r) => {
      const currency = asCurrency(r.currency)
      const amount = num(r.amount)
      return {
        id: r.invoice_id,
        date: r.invoice_date,
        dueDate: r.due_date,
        customer: r.customer_name,
        description: r.description,
        currency,
        amount,
        usd: round2(toUsd(amount, currency, rateOn(rates, r.invoice_date))),
        paid: 0,
        outstanding: amount,
        status: 'unpaid' as const,
        overdue: false,
        payments: [],
        reasons: [],
        flags: [],
      }
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
}

const PREFIX = /^(RTGS|ZIPIT|TRF|TRANSFER|EFT|CASH DEP(OSIT)?|DEP(OSIT)?|CR|CREDIT|FROM|BY)\b[\s:-]*/i

function payerFromNarration(desc: string): string {
  let s = desc.trim()
  for (let i = 0; i < 4; i++) {
    const next = s.replace(PREFIX, '')
    if (next === s) break
    s = next
  }
  return s || desc
}

function loadPayments(bank: string, mobile: string, rates: Record<string, number>): Payment[] {
  const out: Payment[] = []
  for (const r of parseCsv(bank)) {
    if (!r.record_id) continue
    const credit = num(r.credit)
    const debit = num(r.debit)
    const currency = asCurrency(r.currency)
    const rate = rateOn(rates, r.date)
    const amount = credit || debit
    const desc = r.description || ''
    out.push({
      id: r.record_id,
      source: 'bank',
      date: r.date,
      payer: payerFromNarration(desc),
      description: desc,
      reference: r.reference || '',
      amount,
      direction: credit > 0 ? 'in' : 'out',
      currency,
      rate,
      usd: round2(toUsd(amount, currency, rate)),
      kind: 'unmatched',
      allocations: [],
      reasons: [],
      flags: [],
    })
  }
  for (const r of parseCsv(mobile)) {
    if (!r.record_id) continue
    const raw = num(r.amount)
    const currency = asCurrency(r.currency)
    const rate = rateOn(rates, r.date)
    const amount = Math.abs(raw)
    const who = r.counterparty ? ` from ${r.counterparty}` : ''
    const number = r.counterparty_number ? ` (${r.counterparty_number})` : ''
    out.push({
      id: r.record_id,
      source: 'mobile',
      date: r.date,
      payer: r.counterparty || '',
      description: `${r.transaction_type}${who}${number}`,
      reference: r.reference || '',
      amount,
      direction: raw < 0 || /sent|fee|charge|withdraw/i.test(r.transaction_type) ? 'out' : 'in',
      currency,
      rate,
      usd: round2(toUsd(amount, currency, rate)),
      kind: 'unmatched',
      allocations: [],
      reasons: [],
      flags: [],
    })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
}

/** Put `amount` (in the invoice's currency) of payment `p` against `inv`. */
function allocate(p: Payment, inv: Invoice, amount: number, confidence: Allocation['confidence'], reasons: string[], flags: string[]) {
  const value = round2(amount)
  const conv = convertReason(p, inv, toInvoiceCurrency(p.amount, p, inv))
  const a: Allocation = {
    invoiceId: inv.id,
    paymentId: p.id,
    amount: value,
    usd: p.allocations.length || p.currency === inv.currency ? round2(toUsd(value, inv.currency, p.rate)) : p.usd,
    confidence,
    reasons: conv ? [...reasons, conv] : reasons,
    flags: conv ? [...flags, 'converted'] : flags,
  }
  p.allocations.push(a)
  inv.payments.push(a)
  inv.paid = round2(inv.paid + value)
  inv.outstanding = round2(inv.amount - inv.paid)
  p.kind = 'customer'
}

const describeName = (payer: string, customer: string, nm: { score: number; hows: string[] }) =>
  nm.score >= 0.5
    ? `Payer "${payer}" matches ${customer} (${nm.hows.filter(Boolean).join(', ')})`
    : nm.score > 0
      ? `Payer "${payer}" is a loose match for ${customer}`
      : `Payer "${payer}" isn't a name match for ${customer}`

export function reconcile(src: Sources): Reconciliation {
  const rates: Record<string, number> = {}
  for (const r of parseCsv(src.rates)) if (r.date) rates[r.date] = num(r.zig_per_usd)

  const invoices = loadInvoices(src.invoices, rates)
  const payments = loadPayments(src.bank, src.mobile, rates)
  const byId = new Map(invoices.map((i) => [i.id, i]))
  const ids = new Set(byId.keys())
  const asOf = payments.reduce((m, p) => (p.date > m ? p.date : m), '')
  const open = (inv: Invoice) => inv.outstanding > 0.011

  // 1. What is not customer money: fees, transfers out, reversals.
  for (const p of payments) {
    const text = `${p.description} ${p.reference}`
    if (/reversal|rvsl|reversed/i.test(text)) {
      p.kind = 'reversal'
    } else if (p.direction === 'out' && /fee|charge|imtt|tax|maint|levy|commission/i.test(text)) {
      p.kind = 'fee'
      p.reasons.push(p.source === 'bank' ? 'A bank charge, not customer money' : 'A mobile money fee, not customer money')
    } else if (p.direction === 'out') {
      p.kind = 'outgoing'
      p.reasons.push('Money going out, not a customer payment')
    }
  }

  // 2. Duplicates: the same payer sending the same amount again within ten days.
  const moneyIn = payments.filter((p) => p.direction === 'in' && p.kind === 'unmatched')
  for (let i = 0; i < moneyIn.length; i++) {
    const p = moneyIn[i]
    if (p.kind !== 'unmatched') continue
    for (let j = i + 1; j < moneyIn.length; j++) {
      const q = moneyIn[j]
      if (q.kind !== 'unmatched') continue
      if (q.currency !== p.currency || Math.abs(q.amount - p.amount) > 0.011) continue
      const gap = daysBetween(p.date, q.date)
      if (gap > 10) break
      const samePayer =
        payerKey(q.payer) === payerKey(p.payer) || Math.max(nameMatch(p.payer, q.payer).score, nameMatch(q.payer, p.payer).score) >= 0.5
      if (!samePayer) continue
      // The copy that names an invoice is the real one; the other is the double.
      const keep = !invoiceIdFromReference(p.reference, ids) && invoiceIdFromReference(q.reference, ids) ? q : p
      const dup = keep === p ? q : p
      dup.kind = 'duplicate'
      dup.duplicateOf = keep.id
      const when = gap === 0 ? 'on the same day' : `${gap} day${gap === 1 ? '' : 's'} apart`
      dup.reasons.push(`Same payer ("${dup.payer}" and "${keep.payer}") and the same ${money(dup.amount, dup.currency)} as ${keep.id}, ${when}: looks like a double payment`)
      dup.flags.push('duplicate')
      if (dup === p) break
    }
  }

  // 3. Payments that carry an invoice reference, in any spelling. Learn which payer names belong to which customer.
  const aliases: Record<string, string> = {}
  for (const p of moneyIn) {
    if (p.kind !== 'unmatched') continue
    const refId = invoiceIdFromReference(p.reference, ids)
    if (!refId) continue
    const inv = byId.get(refId)!
    const nm = nameMatch(p.payer, inv.customer)
    const value = toInvoiceCurrency(p.amount, p, inv)
    const reasons = [`Reference "${p.reference}" points to ${inv.id}`, describeName(p.payer, inv.customer, nm)]
    if (nm.score === 0) reasons[1] += ', so the reference is doing the work'
    const flags: string[] = []
    if (nm.score > 0 && nm.score < 0.5) flags.push('fuzzy-name')

    // A reference can be wrong: the payment fits another open invoice of the same customer exactly, and not this one.
    const target = fitTarget(p, inv)
    if (target === null) {
      const better = invoices.find(
        (o) => o.id !== inv.id && open(o) && (o.customer === inv.customer || nameMatch(p.payer, o.customer).score >= 0.5) && fitTarget(p, o) !== null,
      )
      if (better) {
        const why = `Reference "${p.reference}" says ${inv.id}, but ${money(value, inv.currency)} doesn't fit it (${money(inv.outstanding, inv.currency)} outstanding) and fits ${better.id} for ${better.customer} exactly`
        allocate(p, better, fitTarget(p, better)!, 'medium', [why], ['wrong-reference'])
        p.flags.push('wrong-reference')
        aliases[payerKey(p.payer)] = better.customer
        continue
      }
    }
    if (target !== null) reasons.push(`Amount ${money(value, inv.currency)} matches the invoice`)
    else if (value < inv.outstanding) reasons.push(`${money(value, inv.currency)} is part of the ${money(inv.amount, inv.currency)} invoice`)
    else reasons.push(`${money(value, inv.currency)} is more than the ${money(inv.outstanding, inv.currency)} still owed`)
    allocate(p, inv, target ?? value, nm.score >= 0.5 || target !== null ? 'high' : 'medium', reasons, flags)
    if (nm.score < 1) aliases[payerKey(p.payer)] = inv.customer
  }

  // 4. Reversals: take the reversed payment back off its invoice, so the invoice is open again for later money.
  for (const p of payments) {
    if (p.kind !== 'reversal') continue
    const refId = invoiceIdFromReference(p.reference, ids) ?? invoiceIdFromReference(p.description, ids)
    const inv = refId ? byId.get(refId) : undefined
    const pool = inv ? inv.payments.map((a) => payments.find((q) => q.id === a.paymentId)!) : payments
    const original = pool.find(
      (q) => q && q.direction === 'in' && q.currency === p.currency && Math.abs(q.amount - p.amount) <= 0.011 && q.date <= p.date && !q.flags.includes('reversed'),
    )
    if (original) {
      p.reversesPaymentId = original.id
      original.flags.push('reversed')
      for (const a of original.allocations) {
        const t = byId.get(a.invoiceId)!
        t.payments = t.payments.filter((x) => x.paymentId !== original.id)
        t.paid = round2(t.paid - a.amount)
        t.outstanding = round2(t.amount - t.paid)
        t.flags.push('reversal')
        t.reasons.push(`${original.id} for ${money(a.amount, t.currency)} was reversed by ${p.id} on ${p.date}`)
      }
      original.allocations = []
      original.kind = 'customer'
      original.reasons.push(`Reversed by ${p.id} on ${p.date}, so it no longer counts`)
      const paying = inv ? `, which had been paying ${inv.id}` : ''
      p.reasons.push(`Reverses ${original.id} (${money(p.amount, p.currency)} from "${original.payer}" on ${original.date})${paying}`)
    } else {
      p.reasons.push(`A reversal of ${money(p.amount, p.currency)}${inv ? ` against ${inv.id}` : ''}, but no matching payment was found to undo`)
      p.flags.push('unexplained')
    }
  }

  // 5. Payments without a usable reference. First the exact fits, then the rest oldest-invoice-first.
  const customers = Array.from(new Set(invoices.map((i) => i.customer)))
  const whoIs = (p: Payment) => {
    const alias = aliases[payerKey(p.payer)]
    if (alias) return { customer: alias, nm: { score: 1, hows: [`"${p.payer}" paid ${alias}'s invoices before, by reference`] } }
    let best = { customer: '', nm: { score: 0, hows: [] as string[] } }
    for (const c of customers) {
      const nm = nameMatch(p.payer, c)
      if (nm.score > best.nm.score) best = { customer: c, nm }
    }
    return best
  }
  const refReason = (p: Payment) => (p.reference ? `Reference "${p.reference}" names no invoice` : 'No reference given')

  // 5a. One payment that settles one invoice exactly.
  for (const p of moneyIn) {
    if (p.kind !== 'unmatched') continue
    const who = whoIs(p)
    type Cand = { inv: Invoice; score: number; nm: { score: number; hows: string[] } }
    const cands: Cand[] = []
    for (const inv of invoices) {
      if (!open(inv) || daysBetween(inv.date, p.date) < -3) continue
      if (fitTarget(p, inv) === null) continue
      const nm = who.customer === inv.customer ? who.nm : nameMatch(p.payer, inv.customer)
      if (nm.score < 0.3) continue
      cands.push({ inv, nm, score: nm.score + Math.min(0.3, Math.max(0, daysBetween(inv.date, p.date)) / 200) })
    }
    cands.sort((a, b) => b.score - a.score)
    const best = cands[0]
    if (!best) continue
    const inv = best.inv
    const target = fitTarget(p, inv)!
    const reasons = [refReason(p), describeName(p.payer, inv.customer, best.nm), `${money(toInvoiceCurrency(p.amount, p, inv), inv.currency)} settles ${inv.id} exactly, invoiced ${inv.date}`]
    if (cands[1] && cands[1].score > best.score - 0.05) reasons.push(`${cands[1].inv.id} was a close second`)
    const flags = best.nm.score < 1 ? ['fuzzy-name'] : []
    allocate(p, inv, target, best.nm.score >= 0.5 ? 'high' : 'medium', reasons, flags)
    if (flags.length) p.flags.push('fuzzy-name')
  }

  // 5b. The rest: a known customer's money goes to their open invoices, oldest first, and any surplus is an overpayment.
  for (const p of moneyIn) {
    if (p.kind !== 'unmatched') continue
    const who = whoIs(p)
    const theirs = who.nm.score >= 0.5 ? invoices.filter((i) => i.customer === who.customer && open(i) && daysBetween(i.date, p.date) >= -3) : []
    if (!theirs.length) {
      const from = `${money(p.amount, p.currency)} from "${p.payer}"`
      p.reasons.push(
        who.nm.score >= 0.5
          ? `${refReason(p)}, and ${who.customer} has no open invoice for ${from}`
          : `${refReason(p)}, no customer name looks like "${p.payer}" and no open invoice fits ${from}`,
      )
      p.flags.push('no-invoice')
      continue
    }
    let remaining = p.amount
    const touched: Invoice[] = []
    for (const inv of theirs) {
      if (remaining <= 0.011) break
      const need = toPaymentCurrency(inv.outstanding, p, inv)
      const same = p.currency === inv.currency
      const last = inv === theirs[theirs.length - 1]
      const reasons = [refReason(p), describeName(p.payer, inv.customer, who.nm)]
      if (amountFits(remaining, need, same) || (!last && remaining > need) || (last && remaining > need && remaining - need <= Math.max(0.6, need * 0.015))) {
        reasons.push(touched.length ? `the next ${money(inv.outstanding, inv.currency)} clears ${inv.id}` : `${money(inv.outstanding, inv.currency)} clears ${inv.id}, their oldest open invoice`)
        allocate(p, inv, inv.outstanding, who.nm.score >= 0.7 ? 'high' : 'medium', reasons, touched.length ? ['split'] : [])
        remaining = round2(remaining - need)
        if (amountFits(0, remaining, same) || Math.abs(remaining) <= Math.max(0.6, need * 0.015)) remaining = 0
      } else if (remaining < need) {
        const part = toInvoiceCurrency(remaining, p, inv)
        reasons.push(`${money(part, inv.currency)} is part of ${inv.id} (${money(inv.outstanding, inv.currency)} still open, their oldest)`)
        allocate(p, inv, part, who.nm.score >= 0.7 ? 'medium' : 'low', reasons, ['split'])
        remaining = 0
      } else {
        // Last invoice and the money is more than it needs: clear it and carry the surplus as an overpayment.
        const surplus = toInvoiceCurrency(remaining - need, p, inv)
        reasons.push(`${money(inv.outstanding, inv.currency)} clears ${inv.id} and ${money(surplus, inv.currency)} is left over with nothing to pay`)
        allocate(p, inv, inv.outstanding + surplus, 'medium', reasons, ['overpaid'])
        p.flags.push('overpaid')
        remaining = 0
      }
      touched.push(inv)
    }
    if (touched.length > 1) p.flags.push('split')
  }

  // 6. Duplicate invoices: the same customer billed the same thing for the same amount within days.
  for (let i = 0; i < invoices.length; i++) {
    for (let j = i + 1; j < invoices.length; j++) {
      const a = invoices[i]
      const b = invoices[j]
      const gap = Math.abs(daysBetween(a.date, b.date))
      if (
        a.customer === b.customer &&
        a.currency === b.currency &&
        Math.abs(a.amount - b.amount) <= 0.011 &&
        a.description.toLowerCase() === b.description.toLowerCase() &&
        gap <= 3 &&
        !b.duplicateOf
      ) {
        b.duplicateOf = a.id
        b.flags.push('duplicate-invoice')
        b.reasons.push(`Same customer, description and ${money(b.amount, b.currency)} as ${a.id}, ${gap} day(s) apart: probably billed twice`)
      }
    }
  }

  // 7. Invoice statuses.
  for (const inv of invoices) {
    inv.overdue = inv.dueDate < asOf && inv.outstanding > 0.011
    if (inv.payments.length >= 2) inv.flags.push('split')
    for (const f of ['converted', 'fuzzy-name', 'wrong-reference']) if (inv.payments.some((a) => a.flags.includes(f))) inv.flags.push(f)
    if (Math.abs(inv.outstanding) <= 0.011) {
      inv.status = 'paid'
      inv.outstanding = 0
      inv.reasons.push(
        inv.payments.length > 1
          ? `Paid in full across ${inv.payments.length} payments: ${inv.payments.map((a) => a.paymentId).join(', ')}`
          : `Paid in full by ${inv.payments[0]?.paymentId}`,
      )
    } else if (inv.outstanding < 0) {
      inv.status = 'overpaid'
      inv.reasons.push(`Received ${money(inv.paid, inv.currency)} against ${money(inv.amount, inv.currency)}: ${money(-inv.outstanding, inv.currency)} too much`)
    } else if (inv.payments.length === 0) {
      inv.status = 'unpaid'
      inv.reasons.push(inv.overdue ? `Nothing received; due ${inv.dueDate}, ${daysBetween(inv.dueDate, asOf)} days overdue` : `Nothing received yet; due ${inv.dueDate}`)
    } else {
      inv.status = 'underpaid'
      inv.reasons.push(`Received ${money(inv.paid, inv.currency)} of ${money(inv.amount, inv.currency)}: ${money(inv.outstanding, inv.currency)} short${inv.overdue ? `, due ${inv.dueDate}` : ''}`)
    }
  }
  for (const p of payments) {
    if (p.kind !== 'customer' || !p.allocations.length) continue
    if (p.allocations.length === 1) {
      const inv = byId.get(p.allocations[0].invoiceId)!
      p.reasons.push(`Pays ${inv.id} (${inv.customer}); that invoice is now ${inv.status}`)
    } else p.reasons.push(`Spread across ${p.allocations.map((a) => a.invoiceId).join(', ')}`)
  }

  // 8. The problem list.
  const usdOf = (inv: Invoice, amt: number) => round2(inv.currency === 'USD' ? amt : amt / rateOn(rates, asOf))
  const problems: Problem[] = []
  for (const inv of invoices) {
    const base = { reasons: inv.reasons }
    if (inv.duplicateOf)
      problems.push({ ...base, kind: 'duplicate-invoice', id: inv.id, title: `${inv.id} duplicates ${inv.duplicateOf} (${inv.customer})`, usd: usdOf(inv, inv.amount), amountText: money(inv.amount, inv.currency), date: inv.date })
    if (inv.status === 'unpaid')
      problems.push({ ...base, kind: 'unpaid', id: inv.id, title: `${inv.id} unpaid: ${inv.customer}`, usd: usdOf(inv, inv.outstanding), amountText: money(inv.outstanding, inv.currency), date: inv.dueDate })
    if (inv.status === 'underpaid')
      problems.push({ ...base, kind: 'underpaid', id: inv.id, title: `${inv.id} underpaid: ${inv.customer}`, usd: usdOf(inv, inv.outstanding), amountText: `${money(inv.outstanding, inv.currency)} short`, date: inv.dueDate })
    if (inv.status === 'overpaid')
      problems.push({ ...base, kind: 'overpaid', id: inv.id, title: `${inv.id} overpaid: ${inv.customer}`, usd: usdOf(inv, inv.outstanding), amountText: `${money(-inv.outstanding, inv.currency)} over`, date: inv.date })
    if (inv.flags.includes('wrong-reference'))
      problems.push({
        kind: 'wrong-reference',
        id: inv.id,
        title: `${inv.id} paid with a wrong reference`,
        usd: 0,
        amountText: money(inv.paid, inv.currency),
        reasons: inv.payments.filter((a) => a.flags.includes('wrong-reference')).flatMap((a) => a.reasons),
        date: inv.date,
      })
  }
  for (const p of payments) {
    if (p.kind === 'duplicate') problems.push({ kind: 'duplicate', id: p.id, title: `${p.id} duplicate payment from ${p.payer}`, usd: -p.usd, amountText: money(p.amount, p.currency), reasons: p.reasons, date: p.date })
    if (p.kind === 'reversal') problems.push({ kind: 'reversal', id: p.id, title: `${p.id} reversal${p.reversesPaymentId ? ` of ${p.reversesPaymentId}` : ''}`, usd: p.usd, amountText: money(p.amount, p.currency), reasons: p.reasons, date: p.date })
    if (p.kind === 'fee') problems.push({ kind: 'fee', id: p.id, title: `${p.id} ${p.source === 'bank' ? 'bank' : 'mobile money'} fee`, usd: -p.usd, amountText: money(p.amount, p.currency), reasons: [p.description, ...p.reasons], date: p.date })
    if (p.kind === 'unmatched') problems.push({ kind: 'unmatched', id: p.id, title: `${p.id} money with no invoice from ${p.payer || 'an unknown payer'}`, usd: p.usd, amountText: money(p.amount, p.currency), reasons: p.reasons, date: p.date })
  }
  problems.sort((a, b) => Math.abs(b.usd) - Math.abs(a.usd))

  const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0))
  const summary: Summary = {
    asOf,
    invoices: invoices.length,
    invoicedUsd: sum(invoices.map((i) => i.usd)),
    receivedUsd: sum(payments.filter((p) => p.kind === 'customer' && p.allocations.length).map((p) => p.usd)),
    outstandingUsd: sum(invoices.filter((i) => i.outstanding > 0).map((i) => usdOf(i, i.outstanding))),
    feesUsd: sum(payments.filter((p) => p.kind === 'fee').map((p) => p.usd)),
    unmatchedUsd: sum(payments.filter((p) => p.kind === 'unmatched').map((p) => p.usd)),
    outgoingUsd: sum(payments.filter((p) => p.kind === 'outgoing').map((p) => p.usd)),
    paidInvoices: invoices.filter((i) => i.status === 'paid').length,
    problems: problems.length,
  }
  return { invoices, payments, problems, summary, rates, aliases }
}
