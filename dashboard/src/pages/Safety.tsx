import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useBusiness } from '../app/BusinessProvider'
import { describeFlag, describeTool, fmtDateTime, harareDayStart } from '../lib/format'
import type { AuditRow } from '../lib/types'
import { Badge, Button, EmptyState, ErrorBox, Loading, PageTitle } from '../components/ui'

const checks = [
  { title: 'Sensitive numbers removed', body: 'ID numbers, card numbers and PINs are stripped before any text reaches the model, and the customer is told not to share them.' },
  { title: 'Prices set by the server', body: 'The model can only pick items from the live menu. Totals, delivery fees and sold-out checks are calculated in the database, not by the AI.' },
  { title: 'Hands over when unsure', body: 'Allergies, health questions, complaints, refunds and anything uncertain go to a person. The AI never gives medical, legal or financial advice.' },
  { title: 'Capacity respected', body: 'Table bookings are refused when seats around that time are full. Only confirmed orders and bookings are written.' },
  { title: 'Every reply logged', body: 'Model, response time, actions and guardrail flags for every message are recorded below.' },
]

export function Safety() {
  const { business } = useBusiness()
  const [rows, setRows] = useState<AuditRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!business) return
    setLoading(true)
    setError(null)
    const { data, error } = await supabase.from('ai_audit').select('*').eq('business_id', business.id).order('id', { ascending: false }).limit(300)
    if (error) setError(error.message)
    else setRows((data ?? []) as AuditRow[])
    setLoading(false)
  }, [business])

  useEffect(() => {
    void load()
    const t = setInterval(load, 30_000)
    return () => clearInterval(t)
  }, [load])

  const totals = useMemo(() => {
    const start = harareDayStart(0).getTime()
    const today = rows.filter((r) => new Date(r.created_at).getTime() >= start)
    const withLatency = today.filter((r) => typeof r.latency_ms === 'number')
    const avg = withLatency.length ? withLatency.reduce((s, r) => s + (r.latency_ms ?? 0), 0) / withLatency.length : 0
    return {
      chats: today.length,
      avgSeconds: avg / 1000,
      handoffs: today.filter((r) => (r.tools_called ?? []).includes('handoff_to_staff')).length,
      redactions: today.reduce((s, r) => s + (r.guardrail_flags ?? []).length, 0),
      errors: today.filter((r) => r.ok === false).length,
    }
  }, [rows])

  if (!business) return null

  return (
    <div>
      <PageTitle title="Safety log">
        <Button size="sm" variant="ghost" onClick={load}>
          Refresh
        </Button>
      </PageTitle>

      {error && (
        <div className="mb-4">
          <ErrorBox message={error} onRetry={load} />
        </div>
      )}

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5 mb-6">
        <Stat label="Chats today" value={String(totals.chats)} />
        <Stat label="Average reply" value={totals.chats ? `${totals.avgSeconds.toFixed(1)} s` : '0 s'} />
        <Stat label="Handed to staff" value={String(totals.handoffs)} tone="clay" />
        <Stat label="Redactions" value={String(totals.redactions)} tone="green" />
        <Stat label="Errors" value={String(totals.errors)} tone={totals.errors ? 'red' : undefined} />
      </div>

      <section className="mb-8" aria-label="What is checked on every message">
        <h2 className="text-xl font-bold mb-3">What happens on every message</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {checks.map((c) => (
            <div key={c.title} className="rounded-2xl bg-green-soft/60 border border-green/20 p-4">
              <p className="font-bold text-green">{c.title}</p>
              <p className="text-sm text-ink-soft mt-1">{c.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-label="Audit entries">
        <h2 className="text-xl font-bold mb-3">Every reply, newest first</h2>
        {loading && !rows.length ? (
          <Loading label="Loading the log" />
        ) : rows.length === 0 ? (
          <EmptyState title="Nothing logged yet" hint="Each AI reply adds a line here." />
        ) : (
          <div className="rounded-2xl bg-paper border border-line overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-ink-soft">
                <tr className="border-b border-line">
                  <th className="px-3 py-2 font-semibold">Time</th>
                  <th className="px-3 py-2 font-semibold">Model</th>
                  <th className="px-3 py-2 font-semibold text-right">Reply time</th>
                  <th className="px-3 py-2 font-semibold">Actions</th>
                  <th className="px-3 py-2 font-semibold">Guardrails</th>
                  <th className="px-3 py-2 font-semibold">Result</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0 align-top">
                    <td className="px-3 py-2 whitespace-nowrap">{fmtDateTime(r.created_at)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{r.model ?? '?'}</td>
                    <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{r.latency_ms != null ? `${(r.latency_ms / 1000).toFixed(1)} s` : ''}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        {(r.tools_called ?? []).length === 0 && <span className="text-ink-soft">Answered</span>}
                        {(r.tools_called ?? []).map((t, i) => (
                          <Badge key={i} tone={t === 'handoff_to_staff' ? 'clay' : 'green'}>
                            {describeTool(t)}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        {(r.guardrail_flags ?? []).length === 0 && <span className="text-ink-soft">Clean</span>}
                        {(r.guardrail_flags ?? []).map((f, i) => (
                          <Badge key={i} tone="amber">
                            {describeFlag(f)}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      {r.ok === false ? (
                        <span className="text-red font-semibold" title={r.error ?? ''}>
                          Error{r.error ? `: ${r.error.slice(0, 60)}` : ''}
                        </span>
                      ) : (
                        <span className="text-green font-semibold">OK</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'clay' | 'green' | 'red' }) {
  const colour = tone === 'clay' ? 'text-clay-deep' : tone === 'green' ? 'text-green' : tone === 'red' ? 'text-red' : 'text-ink'
  return (
    <div className="rounded-2xl bg-paper border border-line p-4">
      <p className={`text-3xl font-extrabold leading-none tabular-nums ${colour}`}>{value}</p>
      <p className="text-sm text-ink-soft mt-1">{label}</p>
    </div>
  )
}
