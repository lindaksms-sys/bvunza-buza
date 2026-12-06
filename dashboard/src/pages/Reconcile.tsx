import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  askReconciliation,
  contextFor,
  loadSample,
  money,
  reconcile,
  search,
  type Allocation,
  type Hit,
  type Invoice,
  type Payment,
  type Problem,
  type ProblemKind,
  type Reconciliation,
} from '../lib/recon'
import type { Sources } from '../lib/recon/match'
import { Badge, Button, Loading, Panel, inputClass, type Tone } from '../components/ui'

type Selected = { kind: 'invoice'; id: string } | { kind: 'payment'; id: string } | null

const KINDS: Array<{ kind: ProblemKind | 'all'; label: string; tone: Tone }> = [
  { kind: 'all', label: 'Everything', tone: 'neutral' },
  { kind: 'unpaid', label: 'Unpaid', tone: 'red' },
  { kind: 'underpaid', label: 'Underpaid', tone: 'amber' },
  { kind: 'overpaid', label: 'Overpaid', tone: 'clay' },
  { kind: 'unmatched', label: 'Money with no invoice', tone: 'clay' },
  { kind: 'duplicate', label: 'Duplicate payments', tone: 'red' },
  { kind: 'duplicate-invoice', label: 'Duplicate invoices', tone: 'red' },
  { kind: 'reversal', label: 'Reversals', tone: 'amber' },
  { kind: 'wrong-reference', label: 'Wrong references', tone: 'amber' },
  { kind: 'fee', label: 'Fees', tone: 'neutral' },
]
const toneFor = (k: ProblemKind): Tone => KINDS.find((x) => x.kind === k)?.tone ?? 'neutral'

const STATUS_TONE: Record<Invoice['status'], Tone> = { paid: 'green', unpaid: 'red', underpaid: 'amber', overpaid: 'clay' }
const KIND_TONE: Record<Payment['kind'], Tone> = { customer: 'green', unmatched: 'clay', duplicate: 'red', reversal: 'amber', fee: 'neutral', outgoing: 'neutral' }
const KIND_LABEL: Record<Payment['kind'], string> = {
  customer: 'Customer payment',
  unmatched: 'Money with no invoice',
  duplicate: 'Duplicate',
  reversal: 'Reversal',
  fee: 'Fee',
  outgoing: 'Money out',
}
const FLAG_LABEL: Record<string, string> = {
  split: 'Split payment',
  converted: 'ZiG converted',
  'fuzzy-name': 'Name matched loosely',
  'wrong-reference': 'Wrong reference',
  reversed: 'Reversed',
  duplicate: 'Duplicate',
  'duplicate-invoice': 'Duplicate invoice',
  overpaid: 'Overpaid',
  reversal: 'Had a reversal',
  'no-invoice': 'No invoice fits',
  unexplained: 'Unexplained',
}
const FLAG_TONE: Record<string, Tone> = { split: 'green', converted: 'green', 'fuzzy-name': 'amber', 'wrong-reference': 'amber', reversed: 'red', duplicate: 'red', 'duplicate-invoice': 'red', overpaid: 'clay', reversal: 'amber', 'no-invoice': 'clay', unexplained: 'red' }

const usd = (n: number) => `$${Math.abs(n).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const SUGGESTIONS = [
  'Which invoices are still unpaid and how much is owed in total?',
  'What did B-0023 pay and why?',
  'Show me the duplicate payments',
  'Did Tendai Electrical Services pay INV-2026-1191?',
  'Which payments were reversed?',
  'How much came in with no invoice to match?',
]

export function Reconcile() {
  const [sources, setSources] = useState<Sources | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ProblemKind | 'all'>('all')
  const [selected, setSelected] = useState<Selected>(null)

  useEffect(() => {
    document.title = 'Reconciliation | Bvunza Buza'
    loadSample().then(setSources).catch((e: Error) => setError(e.message))
  }, [])

  const result = useMemo(() => (sources ? reconcile(sources) : null), [sources])
  const hits = useMemo(() => (result ? search(result, query) : []), [result, query])

  if (error) return <p className="p-6 text-red">The spreadsheets couldn't load: {error}</p>
  if (!result) return <Loading label="Matching invoices against the statements" full />

  const { summary } = result
  const problems = filter === 'all' ? result.problems : result.problems.filter((p) => p.kind === filter)
  const counts = new Map<string, number>()
  for (const p of result.problems) counts.set(p.kind, (counts.get(p.kind) ?? 0) + 1)

  const pick = (s: Selected) => {
    setSelected(s)
    document.getElementById('recon-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="min-h-screen bg-cream text-ink">
      <header className="border-b border-line bg-paper/80 backdrop-blur sticky top-0 z-30">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-3 flex flex-wrap items-center gap-4">
          <span className="h-9 w-9 shrink-0 rounded-xl bg-clay text-paper grid place-items-center font-extrabold text-lg" aria-hidden>
            B
          </span>
          <div className="min-w-0">
            <p className="text-xs text-ink-soft leading-none">Bvunza Buza</p>
            <p className="font-bold text-lg leading-tight">Reconciliation</p>
          </div>
          <p className="ml-auto text-sm text-ink-soft">
            {result.invoices.length} invoices, {result.payments.length} statement lines, as of {summary.asOf}
          </p>
          <Upload onLoad={setSources} />
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-5 space-y-5">
        <section className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <Stat label="Invoiced" value={usd(summary.invoicedUsd)} />
          <Stat label="Received and matched" value={usd(summary.receivedUsd)} tone="green" />
          <Stat label="Still owed" value={usd(summary.outstandingUsd)} tone="red" />
          <Stat label="Money with no invoice" value={usd(summary.unmatchedUsd)} tone="clay" />
          <Stat label="Fees paid" value={usd(summary.feesUsd)} />
        </section>

        <section>
          <label className="block">
            <span className="sr-only">Search</span>
            <input
              className={`${inputClass} text-lg py-3`}
              placeholder="Search any invoice, payment, customer, reference or amount: INV-2026-1206, B-0023, Sibanda, 1048.42"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
          </label>
          {query.trim() && (
            <Panel className="mt-2 divide-y divide-line max-h-80 overflow-y-auto">
              {hits.length === 0 && <p className="p-4 text-ink-soft">Nothing matches that.</p>}
              {hits.map((h) => (
                <HitRow key={h.kind === 'invoice' ? h.invoice.id : h.payment.id} hit={h} onPick={pick} />
              ))}
            </Panel>
          )}
        </section>

        <div className="grid lg:grid-cols-[1fr_minmax(0,1.1fr)] gap-5 items-start">
          <section className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h2 className="text-2xl font-bold leading-none">Problems</h2>
              <DownloadProblems problems={result.problems} />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {KINDS.map((k) => {
                const n = k.kind === 'all' ? result.problems.length : (counts.get(k.kind) ?? 0)
                if (k.kind !== 'all' && n === 0) return null
                const active = filter === k.kind
                return (
                  <button
                    key={k.kind}
                    type="button"
                    onClick={() => setFilter(k.kind)}
                    className={`rounded-full border px-3 py-1 text-sm font-semibold transition-colors ${active ? 'bg-ink text-paper border-ink' : 'bg-paper border-line hover:border-ink-soft'}`}
                  >
                    {k.label} <span className={active ? 'opacity-70' : 'text-ink-soft'}>{n}</span>
                  </button>
                )
              })}
            </div>
            <Panel className="divide-y divide-line">
              {problems.map((p) => (
                <ProblemRow key={`${p.kind}-${p.id}`} problem={p} onPick={pick} />
              ))}
              {problems.length === 0 && <p className="p-4 text-ink-soft">Nothing in this list.</p>}
            </Panel>
          </section>

          <section className="space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:pr-1" id="recon-detail">
            <Ask result={result} />
            <Detail result={result} selected={selected} onPick={pick} />
          </section>
        </div>
      </main>
    </div>
  )
}

function Stat({ label, value, tone = 'neutral' }: { label: string; value: string; tone?: Tone }) {
  const colour = { green: 'text-green', red: 'text-red', clay: 'text-clay-deep', amber: 'text-amber-deep', neutral: 'text-ink' }[tone]
  return (
    <Panel className="px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{label}</p>
      <p className={`text-2xl font-extrabold leading-tight mt-1 ${colour}`}>{value}</p>
    </Panel>
  )
}

function HitRow({ hit, onPick }: { hit: Hit; onPick: (s: Selected) => void }) {
  if (hit.kind === 'invoice') {
    const i = hit.invoice
    return (
      <button type="button" onClick={() => onPick({ kind: 'invoice', id: i.id })} className="w-full text-left px-4 py-2.5 hover:bg-sand flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-mono font-bold">{i.id}</span>
        <span className="font-semibold">{i.customer}</span>
        <span className="text-ink-soft">{i.description}, {i.date}</span>
        <span className="ml-auto font-semibold">{money(i.amount, i.currency)}</span>
        <Badge tone={STATUS_TONE[i.status]}>{i.status}</Badge>
      </button>
    )
  }
  const p = hit.payment
  return (
    <button type="button" onClick={() => onPick({ kind: 'payment', id: p.id })} className="w-full text-left px-4 py-2.5 hover:bg-sand flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="font-mono font-bold">{p.id}</span>
      <span className="font-semibold">{p.payer || p.description}</span>
      <span className="text-ink-soft">
        {p.reference ? `ref "${p.reference}", ` : ''}
        {p.date}
      </span>
      <span className="ml-auto font-semibold">
        {p.direction === 'out' ? '−' : ''}
        {money(p.amount, p.currency)}
      </span>
      <Badge tone={KIND_TONE[p.kind]}>{KIND_LABEL[p.kind]}</Badge>
    </button>
  )
}

function ProblemRow({ problem, onPick }: { problem: Problem; onPick: (s: Selected) => void }) {
  const kind = problem.id.startsWith('INV') ? 'invoice' : 'payment'
  return (
    <button type="button" onClick={() => onPick({ kind, id: problem.id })} className="w-full text-left px-4 py-3 hover:bg-sand">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Badge tone={toneFor(problem.kind)}>{KINDS.find((k) => k.kind === problem.kind)?.label ?? problem.kind}</Badge>
        <span className="font-semibold">{problem.title}</span>
        <span className="ml-auto font-bold">{problem.amountText}</span>
      </div>
      <p className="mt-1 text-sm text-ink-soft">{problem.reasons[problem.reasons.length - 1]}</p>
    </button>
  )
}

function Flags({ flags }: { flags: string[] }) {
  const unique = Array.from(new Set(flags))
  if (!unique.length) return null
  return (
    <span className="inline-flex flex-wrap gap-1">
      {unique.map((f) => (
        <Badge key={f} tone={FLAG_TONE[f] ?? 'neutral'}>
          {FLAG_LABEL[f] ?? f}
        </Badge>
      ))}
    </span>
  )
}

function Reasons({ reasons, title = 'Why' }: { reasons: string[]; title?: string }) {
  if (!reasons.length) return null
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft mb-1">{title}</p>
      <ul className="space-y-1">
        {reasons.map((r, i) => (
          <li key={i} className="flex gap-2 text-[15px] leading-snug">
            <span className="text-green shrink-0" aria-hidden>
              →
            </span>
            <span>{r}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function AllocationRow({ a, other, onPick }: { a: Allocation; other: ReactNode; onPick: () => void }) {
  return (
    <div className="rounded-xl border border-line bg-cream/60 p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onPick} className="font-mono font-bold underline decoration-line underline-offset-2 hover:text-clay-deep">
          {other}
        </button>
        <Badge tone={a.confidence === 'high' ? 'green' : a.confidence === 'medium' ? 'amber' : 'clay'}>{a.confidence} confidence</Badge>
        <Flags flags={a.flags} />
      </div>
      <Reasons reasons={a.reasons} />
    </div>
  )
}

function Detail({ result, selected, onPick }: { result: Reconciliation; selected: Selected; onPick: (s: Selected) => void }) {
  if (!selected) {
    return (
      <Panel className="p-5">
        <p className="text-lg font-semibold">Pick anything to see what it matched and why.</p>
        <p className="mt-1 text-ink-soft">
          Search above, or open a problem on the left. Every match carries its reasons: the reference it used, how the payer name was read, the exchange rate applied and which
          invoices a split payment covers.
        </p>
      </Panel>
    )
  }
  if (selected.kind === 'invoice') {
    const i = result.invoices.find((x) => x.id === selected.id)
    if (!i) return null
    return (
      <Panel className="p-5 space-y-4">
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0">
            <p className="font-mono text-sm text-ink-soft">{i.id}</p>
            <h3 className="text-xl font-bold leading-tight">{i.customer}</h3>
            <p className="text-ink-soft">
              {i.description}. Invoiced {i.date}, due {i.dueDate}
              {i.overdue ? ', overdue' : ''}.
            </p>
          </div>
          <div className="ml-auto text-right">
            <p className="text-2xl font-extrabold">{money(i.amount, i.currency)}</p>
            <Badge tone={STATUS_TONE[i.status]}>{i.status}</Badge>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <Mini label="Invoiced" value={money(i.amount, i.currency)} />
          <Mini label="Received" value={money(i.paid, i.currency)} />
          <Mini label={i.outstanding < 0 ? 'Over' : 'Still owed'} value={money(i.outstanding, i.currency)} />
        </div>
        <Flags flags={i.flags} />
        <Reasons reasons={i.reasons} title="Status" />
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
            {i.payments.length ? `Paid by ${i.payments.length} payment${i.payments.length === 1 ? '' : 's'}` : 'No payment matched'}
          </p>
          {i.payments.map((a) => {
            const p = result.payments.find((x) => x.id === a.paymentId)!
            return (
              <AllocationRow
                key={a.paymentId}
                a={a}
                onPick={() => onPick({ kind: 'payment', id: a.paymentId })}
                other={
                  <>
                    {p.id} · {p.payer} · {money(p.amount, p.currency)} on {p.date}
                  </>
                }
              />
            )
          })}
        </div>
      </Panel>
    )
  }
  const p = result.payments.find((x) => x.id === selected.id)
  if (!p) return null
  const converted = p.currency === 'ZiG' ? ` (${usd(p.usd)} at ${p.rate.toFixed(4)})` : ''
  return (
    <Panel className="p-5 space-y-4">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0">
          <p className="font-mono text-sm text-ink-soft">
            {p.id} · {p.source === 'bank' ? 'bank statement' : 'mobile money'}
          </p>
          <h3 className="text-xl font-bold leading-tight">{p.payer || p.description}</h3>
          <p className="text-ink-soft">
            {p.description}
            {p.reference ? `. Reference "${p.reference}"` : '. No reference'}. {p.date}.
          </p>
        </div>
        <div className="ml-auto text-right">
          <p className="text-2xl font-extrabold">
            {p.direction === 'out' ? '−' : ''}
            {money(p.amount, p.currency)}
          </p>
          <p className="text-sm text-ink-soft">{converted}</p>
          <Badge tone={KIND_TONE[p.kind]}>{KIND_LABEL[p.kind]}</Badge>
        </div>
      </div>
      <Flags flags={p.flags} />
      <Reasons reasons={p.reasons} title="What happened" />
      {p.reversesPaymentId && (
        <Button size="sm" onClick={() => onPick({ kind: 'payment', id: p.reversesPaymentId! })}>
          Open {p.reversesPaymentId}
        </Button>
      )}
      {p.duplicateOf && (
        <Button size="sm" onClick={() => onPick({ kind: 'payment', id: p.duplicateOf! })}>
          Open the original, {p.duplicateOf}
        </Button>
      )}
      {p.allocations.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{p.allocations.length === 1 ? 'Matched to' : `Spread across ${p.allocations.length} invoices`}</p>
          {p.allocations.map((a) => {
            const i = result.invoices.find((x) => x.id === a.invoiceId)!
            return (
              <AllocationRow
                key={a.invoiceId}
                a={a}
                onPick={() => onPick({ kind: 'invoice', id: a.invoiceId })}
                other={
                  <>
                    {i.id} · {i.customer} · {money(a.amount, i.currency)} of {money(i.amount, i.currency)}
                  </>
                }
              />
            )
          })}
        </div>
      )}
    </Panel>
  )
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-sand/60 px-2 py-2">
      <p className="text-xs text-ink-soft">{label}</p>
      <p className="font-bold">{value}</p>
    </div>
  )
}

type Turn = { q: string; a?: string; model?: string; error?: string }

/** The model answers in light markdown; bold is the only mark worth keeping. */
function withBold(text: string): ReactNode {
  const parts = text.replace(/^#+\s*/gm, '').split('**')
  return parts.map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))
}

function Ask({ result }: { result: Reconciliation }) {
  const [question, setQuestion] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [busy, setBusy] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' })
  }, [turns])

  const ask = async (q: string) => {
    const text = q.trim()
    if (!text || busy) return
    setBusy(true)
    setQuestion('')
    setTurns((t) => [...t, { q: text }])
    try {
      const r = await askReconciliation(text, contextFor(result, text))
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, a: r.answer, model: r.model } : x)))
    } catch (e) {
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, error: (e as Error).message } : x)))
    } finally {
      setBusy(false)
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void ask(question)
  }

  return (
    <Panel className="p-5 space-y-3">
      <div>
        <h3 className="text-xl font-bold leading-tight">Ask the books anything</h3>
        <p className="text-ink-soft text-sm">
          The answer comes from CAIMEX, given only the matching above. It can't see anything the problem list and the records don't say.
        </p>
      </div>
      {turns.length > 0 && (
        <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
          {turns.map((t, i) => (
            <div key={i} className="space-y-1.5">
              <p className="rounded-2xl rounded-br-md bg-sand px-3 py-2 font-semibold w-fit ml-auto max-w-[90%]">{t.q}</p>
              {t.a && <p className="rounded-2xl rounded-bl-md bg-green-soft px-3 py-2 whitespace-pre-wrap max-w-[95%]">{withBold(t.a)}</p>}
              {t.error && <p className="rounded-2xl bg-red-soft text-red px-3 py-2 max-w-[95%]">{t.error}</p>}
              {!t.a && !t.error && <p className="text-ink-soft text-sm px-1">Thinking…</p>}
              {t.model && <p className="text-xs text-ink-soft px-1">{t.model}</p>}
            </div>
          ))}
          <div ref={endRef} />
        </div>
      )}
      <form onSubmit={submit} className="flex gap-2">
        <input className={inputClass} placeholder="Type a question" value={question} onChange={(e) => setQuestion(e.target.value)} disabled={busy} />
        <Button type="submit" variant="primary" disabled={busy || !question.trim()}>
          Ask
        </Button>
      </form>
      <div className="flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button key={s} type="button" onClick={() => void ask(s)} disabled={busy} className="rounded-full border border-line bg-paper px-3 py-1 text-sm hover:border-ink-soft disabled:opacity-50">
            {s}
          </button>
        ))}
      </div>
    </Panel>
  )
}

function Upload({ onLoad }: { onLoad: (s: Sources) => void }) {
  const [open, setOpen] = useState(false)
  const [files, setFiles] = useState<Partial<Record<keyof Sources, File>>>({})
  const [err, setErr] = useState<string | null>(null)
  const slots: Array<[keyof Sources, string]> = [
    ['invoices', 'Invoices'],
    ['bank', 'Bank statement'],
    ['mobile', 'Mobile money statement'],
    ['rates', 'ZiG rates'],
  ]
  const load = async () => {
    try {
      const base = await loadSample()
      const next = { ...base }
      for (const [k] of slots) if (files[k]) next[k] = await files[k]!.text()
      onLoad(next)
      setOpen(false)
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  return (
    <div className="relative">
      <Button size="sm" onClick={() => setOpen((o) => !o)}>
        {open ? 'Close' : 'Use your own files'}
      </Button>
      {open && (
        <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-line bg-paper p-4 shadow-xl space-y-3 z-40">
          <p className="text-sm text-ink-soft">Same columns as the sample. Leave a slot empty to keep the sample file for it.</p>
          {slots.map(([k, label]) => (
            <label key={k} className="block text-sm">
              <span className="font-semibold">{label}</span>
              <input type="file" accept=".csv,text/csv" className="block w-full text-sm mt-0.5" onChange={(e) => setFiles((f) => ({ ...f, [k]: e.target.files?.[0] }))} />
            </label>
          ))}
          {err && <p className="text-sm text-red">{err}</p>}
          <Button variant="primary" size="sm" onClick={() => void load()}>
            Reconcile these
          </Button>
        </div>
      )}
    </div>
  )
}

function DownloadProblems({ problems }: { problems: Problem[] }) {
  const download = () => {
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`
    const rows = [['kind', 'id', 'title', 'amount', 'usd', 'date', 'reasons'].join(',')]
    for (const p of problems) rows.push([p.kind, p.id, esc(p.title), esc(p.amountText), String(p.usd), p.date, esc(p.reasons.join(' | '))].join(','))
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'reconciliation-problems.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }
  return (
    <Button size="sm" onClick={download}>
      Download the list
    </Button>
  )
}
