export type Currency = 'USD' | 'ZiG'

export type PaymentKind = 'customer' | 'unmatched' | 'duplicate' | 'reversal' | 'fee' | 'outgoing'
export type InvoiceStatus = 'paid' | 'unpaid' | 'underpaid' | 'overpaid'

export type Allocation = {
  invoiceId: string
  paymentId: string
  /** What this payment covers, in the invoice's currency. */
  amount: number
  usd: number
  confidence: 'high' | 'medium' | 'low'
  reasons: string[]
  flags: string[]
}

export type Payment = {
  id: string
  source: 'bank' | 'mobile'
  date: string
  payer: string
  description: string
  reference: string
  /** Positive, in the statement's currency. */
  amount: number
  direction: 'in' | 'out'
  currency: Currency
  rate: number
  usd: number
  kind: PaymentKind
  allocations: Allocation[]
  reasons: string[]
  flags: string[]
  reversesPaymentId?: string
  duplicateOf?: string
}

export type Invoice = {
  id: string
  date: string
  dueDate: string
  customer: string
  description: string
  currency: Currency
  amount: number
  usd: number
  paid: number
  outstanding: number
  status: InvoiceStatus
  overdue: boolean
  payments: Allocation[]
  reasons: string[]
  flags: string[]
  duplicateOf?: string
}

export type ProblemKind =
  | 'unpaid'
  | 'underpaid'
  | 'overpaid'
  | 'duplicate'
  | 'duplicate-invoice'
  | 'fee'
  | 'reversal'
  | 'unmatched'
  | 'wrong-reference'

export type Problem = {
  kind: ProblemKind
  id: string
  title: string
  /** Signed in USD: money owed to the business is positive. */
  usd: number
  amountText: string
  reasons: string[]
  date: string
}

export type Summary = {
  asOf: string
  invoices: number
  invoicedUsd: number
  receivedUsd: number
  outstandingUsd: number
  feesUsd: number
  unmatchedUsd: number
  outgoingUsd: number
  paidInvoices: number
  problems: number
}

export type Reconciliation = {
  invoices: Invoice[]
  payments: Payment[]
  problems: Problem[]
  summary: Summary
  rates: Record<string, number>
  aliases: Record<string, string>
}
