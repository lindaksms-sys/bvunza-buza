// Run with: npm run test:recon (esbuild bundles this file, node runs it).
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { parseCsv } from '../src/lib/recon/csv'
import { invoiceIdFromReference, nameScore } from '../src/lib/recon/names'
import { reconcile } from '../src/lib/recon/match'

const read = (f: string) => readFileSync(`public/recon/${f}`, 'utf8')
const ids = new Set(parseCsv(read('invoices.csv')).map((r) => r.invoice_id))

let passed = 0
function test(name: string, fn: () => void) {
  try {
    fn()
    passed++
  } catch (e) {
    console.error(`FAIL ${name}\n  ${(e as Error).message}`)
    process.exitCode = 1
  }
}

test('csv parses quoted commas', () => {
  const rows = parseCsv('a,b\n"x, y",2\n')
  assert.deepEqual(rows, [{ a: 'x, y', b: '2' }])
})

test('references in every spelling resolve to the invoice', () => {
  for (const ref of ['INV1254', 'INV-1254', 'INV-2026-1254', 'inv 1254', '1254', 'Inv#1254', 'INV2026-1254']) {
    assert.equal(invoiceIdFromReference(ref, ids), 'INV-2026-1254', ref)
  }
  assert.equal(invoiceIdFromReference('PAYMENT', ids), null)
  assert.equal(invoiceIdFromReference('INV-9999', ids), null)
})

test('abbreviated and initialled payer names score against the customer', () => {
  const good: Array<[string, string]> = [
    ['T SIBANDA ELEC', 'Tendai Electrical Services'],
    ['BYO PLUMB WORKS', 'Bulawayo Plumbing Works'],
    ['S NDLOVU', 'Ndlovu General Dealer'],
    ['Chitown Grocers', 'Chitungwiza Grocers'],
    ['BEITBRIDGE FRGHT AGNTS', 'Beitbridge Freight Agents'],
    ['MSV BUILDING', 'Masvingo Building Centre'],
    ['Kdm Welding', 'Kadoma Welding & Fabrication'],
  ]
  for (const [payer, customer] of good) assert.ok(nameScore(payer, customer) >= 0.5, `${payer} vs ${customer}`)
  assert.ok(nameScore('HOPE CHURCH', 'Tendai Electrical Services') < 0.3)
  assert.ok(nameScore('Mbare Bakery', 'Mbare Bakery') > nameScore('Mbare Bakery', 'Nyanga Tea Rooms'))
})

const r = reconcile({
  invoices: read('invoices.csv'),
  bank: read('bank_statement.csv'),
  mobile: read('mobile_money_statement.csv'),
  rates: read('zig_usd_rates.csv'),
})
const pay = (id: string) => r.payments.find((p) => p.id === id)!
const inv = (id: string) => r.invoices.find((i) => i.id === id)!

test('a ZiG payment is converted at the day rate and matches the USD invoice', () => {
  const p = pay('B-0023')
  assert.equal(p.currency, 'ZiG')
  assert.ok(Math.abs(p.usd - 1048.42) < 1, String(p.usd))
  assert.equal(p.allocations[0]?.invoiceId, 'INV-2026-1206')
  assert.equal(inv('INV-2026-1206').status, 'paid')
})

test('three bank credits add up to one invoice: a split payment', () => {
  const i = inv('INV-2026-1238')
  assert.deepEqual(i.payments.map((a) => a.paymentId).sort(), ['B-0102', 'B-0109', 'B-0119'])
  assert.equal(i.status, 'paid')
  assert.ok(i.flags.includes('split'))
})

test('a payment short of the invoice leaves it underpaid with the shortfall', () => {
  const i = inv('INV-2026-1093')
  assert.equal(i.status, 'underpaid')
  assert.ok(Math.abs(i.outstanding - (1827.85 - 1289.9)) < 0.02, String(i.outstanding))
})

test('an initial plus surname with no reference still lands on the invoice the amount fits', () => {
  const p = pay('B-0065')
  assert.equal(p.allocations[0]?.invoiceId && inv(p.allocations[0].invoiceId).customer, 'Thandiwe Day Care')
})

test('the same amount from the same payer days apart is a duplicate', () => {
  assert.equal(pay('B-0062').kind, 'duplicate')
  assert.equal(pay('B-0061').kind, 'customer')
})

test('a reversal takes its payment back off the invoice', () => {
  const rev = r.payments.find((p) => p.id === 'B-0013')!
  assert.equal(rev.kind, 'reversal')
  assert.ok(rev.reversesPaymentId, 'should point at the payment it reverses')
  const original = pay(rev.reversesPaymentId!)
  assert.ok(original.flags.includes('reversed'))
})

test('fees and outgoing transfers are never customer money', () => {
  assert.equal(pay('B-0002').kind, 'fee')
  assert.ok(r.payments.filter((p) => p.kind === 'outgoing').length > 0)
  assert.ok(r.payments.filter((p) => p.kind === 'fee').every((p) => p.allocations.length === 0))
})

test('money from an unknown payer with no reference is money with no invoice', () => {
  const orphan = r.payments.find((p) => /HOPE CHURCH/i.test(p.payer))!
  assert.equal(orphan.kind, 'unmatched')
})

test('every money-in payment is either allocated or explained', () => {
  for (const p of r.payments) {
    assert.ok(p.reasons.length > 0, `${p.id} has no reason`)
  }
  const problems = r.problems
  for (const k of ['unpaid', 'underpaid', 'overpaid', 'duplicate', 'fee', 'reversal', 'unmatched'] as const) {
    assert.ok(problems.some((x) => x.kind === k), `no ${k} problems found`)
  }
})

console.log(`${passed} passed`)
