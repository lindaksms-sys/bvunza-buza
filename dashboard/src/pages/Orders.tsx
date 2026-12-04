import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { supabase } from '../lib/supabase'
import { useBusiness } from '../app/BusinessProvider'
import { useRealtime, applyChange } from '../lib/realtime'
import { chime } from '../lib/chime'
import { fmtTime, money, timeAgo } from '../lib/format'
import type { Order, OrderStatus } from '../lib/types'
import { Badge, Button, ConfirmDialog, EmptyState, ErrorBox, Loading, PageTitle } from '../components/ui'

const columns: Array<{ status: OrderStatus; title: string; band: string; next: OrderStatus; nextLabel: string }> = [
  { status: 'new', title: 'New', band: 'bg-clay text-paper', next: 'preparing', nextLabel: 'Start preparing' },
  { status: 'preparing', title: 'Preparing', band: 'bg-amber text-ink', next: 'ready', nextLabel: 'Mark ready' },
  { status: 'ready', title: 'Ready', band: 'bg-green text-paper', next: 'completed', nextLabel: 'Complete' },
]

export function Orders() {
  const { business } = useBusiness()
  const [params, setParams] = useSearchParams()
  const kitchen = params.get('kitchen') === '1'
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showDone, setShowDone] = useState(false)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const [cancelId, setCancelId] = useState<string | null>(null)
  const loadedAt = useRef(0)

  const load = useCallback(async () => {
    if (!business) return
    setLoading(true)
    setError(null)
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('business_id', business.id)
      .order('created_at', { ascending: false })
      .limit(300)
    if (error) setError(error.message)
    else setOrders((data ?? []) as Order[])
    loadedAt.current = Date.now()
    setLoading(false)
  }, [business])

  useEffect(() => {
    void load()
  }, [load])

  useRealtime<Order>('orders', business?.id, (payload) => {
    setOrders((prev) => applyChange(prev, payload))
    if (payload.eventType === 'INSERT') {
      const id = (payload.new as Order).id
      chime()
      setFresh((s) => new Set(s).add(id))
      setTimeout(() => {
        setFresh((s) => {
          const n = new Set(s)
          n.delete(id)
          return n
        })
      }, 6000)
    }
  })

  const update = async (id: string, patch: Partial<Order>) => {
    setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)))
    const { error } = await supabase.from('orders').update(patch).eq('id', id)
    if (error) {
      setError(error.message)
      void load()
    }
  }

  const byStatus = useMemo(() => {
    const map: Record<OrderStatus, Order[]> = { new: [], preparing: [], ready: [], completed: [], cancelled: [] }
    for (const o of orders) map[o.status]?.push(o)
    map.new.sort((a, b) => a.created_at.localeCompare(b.created_at))
    map.preparing.sort((a, b) => a.created_at.localeCompare(b.created_at))
    map.ready.sort((a, b) => a.created_at.localeCompare(b.created_at))
    return map
  }, [orders])

  const toggleKitchen = () => {
    const next = new URLSearchParams(params)
    if (kitchen) {
      next.delete('kitchen')
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    } else {
      next.set('kitchen', '1')
      void document.documentElement.requestFullscreen?.().catch(() => {})
    }
    setParams(next, { replace: true })
  }

  if (!business) return null

  const done = [...byStatus.completed, ...byStatus.cancelled].sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  const open = byStatus.new.length + byStatus.preparing.length + byStatus.ready.length

  return (
    <div>
      {kitchen ? (
        <div className="flex items-center justify-between gap-3 mb-4">
          <h1 className="text-3xl sm:text-4xl font-bold leading-none">
            {business.name} <span className="text-ink-soft font-semibold text-xl sm:text-2xl">kitchen</span>
          </h1>
          <Button size="sm" variant="ghost" onClick={toggleKitchen}>
            Exit kitchen view
          </Button>
        </div>
      ) : (
        <PageTitle title="Orders">
          <Button
            size="sm"
            variant={showDone ? 'secondary' : 'ghost'}
            aria-pressed={showDone}
            onClick={() => setShowDone((v) => !v)}
          >
            {showDone ? 'Hide completed and cancelled' : `Show completed and cancelled (${done.length})`}
          </Button>
          <Button size="sm" variant="green" onClick={toggleKitchen}>
            Kitchen view
          </Button>
        </PageTitle>
      )}

      {error && (
        <div className="mb-4">
          <ErrorBox message={error} onRetry={load} />
        </div>
      )}

      {loading && !orders.length ? (
        <Loading label="Loading orders" />
      ) : (
        <>
          {open === 0 && !kitchen && (
            <div className="mb-4">
              <EmptyState
                title="No open orders"
                hint="New orders from WhatsApp and the web chat land here the moment the AI confirms them."
              />
            </div>
          )}
          <div className={`grid gap-4 ${kitchen ? 'grid-cols-3' : 'grid-cols-1 md:grid-cols-3'}`}>
            {columns.map((col) => (
              <section key={col.status} aria-label={`${col.title} orders`} className="min-w-0">
                <h2
                  className={`flex items-baseline justify-between rounded-xl px-4 py-2 mb-3 font-bold ${col.band} ${
                    kitchen ? 'text-2xl' : 'text-lg'
                  }`}
                >
                  {col.title}
                  <span className="text-base font-semibold opacity-80">{byStatus[col.status].length}</span>
                </h2>
                <div className="space-y-3">
                  {byStatus[col.status].length === 0 && (
                    <p className={`text-ink-soft px-1 ${kitchen ? 'text-xl' : ''}`}>Nothing here</p>
                  )}
                  {byStatus[col.status].map((o) => (
                    <OrderCard
                      key={o.id}
                      order={o}
                      kitchen={kitchen}
                      fresh={fresh.has(o.id)}
                      nextLabel={col.nextLabel}
                      onNext={() => update(o.id, { status: col.next })}
                      onPaid={() => update(o.id, { payment_status: 'paid' })}
                      onCancel={() => setCancelId(o.id)}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>

          {showDone && !kitchen && (
            <section className="mt-8" aria-label="Completed and cancelled orders">
              <h2 className="text-lg font-bold mb-3 text-ink-soft">Completed and cancelled</h2>
              {done.length === 0 ? (
                <p className="text-ink-soft">None yet today.</p>
              ) : (
                <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                  {done.map((o) => (
                    <OrderCard key={o.id} order={o} kitchen={false} fresh={false} muted />
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      <ConfirmDialog
        open={cancelId !== null}
        title={`Cancel order #${orders.find((o) => o.id === cancelId)?.order_number ?? ''}?`}
        body="The customer won't be told automatically. Reply to them in the Inbox if they need to know."
        confirmLabel="Cancel the order"
        onCancel={() => setCancelId(null)}
        onConfirm={() => {
          if (cancelId) void update(cancelId, { status: 'cancelled' })
          setCancelId(null)
        }}
      />
    </div>
  )
}

function OrderCard({
  order: o,
  kitchen,
  fresh,
  muted = false,
  nextLabel,
  onNext,
  onPaid,
  onCancel,
}: {
  order: Order
  kitchen: boolean
  fresh: boolean
  muted?: boolean
  nextLabel?: string
  onNext?: () => void
  onPaid?: () => void
  onCancel?: () => void
}) {
  const items = Array.isArray(o.items) ? o.items : []
  return (
    <article
      className={`rounded-2xl bg-paper border border-line ${kitchen ? 'p-5' : 'p-4'} ${fresh ? 'animate-glow' : ''} ${
        muted ? 'opacity-70' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`font-extrabold leading-none text-clay-deep ${kitchen ? 'text-5xl' : 'text-3xl'}`}>
            #{o.order_number}
          </p>
          <p className={`mt-1 font-semibold truncate ${kitchen ? 'text-2xl' : 'text-lg'}`}>{o.customer_name || 'Customer'}</p>
        </div>
        <div className="text-right shrink-0">
          <p className={`text-ink-soft ${kitchen ? 'text-lg' : 'text-sm'}`} title={fmtTime(o.created_at)}>
            {timeAgo(o.created_at)}
          </p>
          <Badge tone={o.fulfilment === 'delivery' ? 'amber' : 'green'} className="mt-1">
            {o.fulfilment === 'delivery' ? 'Delivery' : 'Pickup'}
          </Badge>
          {!muted && o.notes?.includes('Changed by customer') && (
            <Badge tone="red" className="mt-1">
              Changed by customer
            </Badge>
          )}
        </div>
      </div>

      {o.fulfilment === 'delivery' && o.delivery_address && (
        <p className={`mt-2 text-ink-soft ${kitchen ? 'text-lg' : 'text-sm'}`}>{o.delivery_address}</p>
      )}

      <ul className={`mt-3 space-y-1 ${kitchen ? 'text-xl' : ''}`}>
        {items.map((it, i) => (
          <li key={i} className="flex gap-2">
            <span className="font-bold text-clay-deep tabular-nums w-8 shrink-0">{it.qty}×</span>
            <span className="flex-1">{it.name}</span>
            {!kitchen && <span className="text-ink-soft tabular-nums">{money(it.line_total_usd)}</span>}
          </li>
        ))}
      </ul>

      {o.notes && <p className={`mt-2 italic text-ink-soft ${kitchen ? 'text-lg' : 'text-sm'}`}>“{o.notes}”</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <span className={`font-bold tabular-nums ${kitchen ? 'text-2xl' : 'text-lg'}`}>{money(o.total_usd)}</span>
        <Badge tone="neutral">{o.payment_method === 'ecocash' ? 'EcoCash' : 'Cash'}</Badge>
        <Badge tone={o.payment_status === 'paid' ? 'green' : 'red'}>{o.payment_status === 'paid' ? 'Paid' : 'Unpaid'}</Badge>
        {muted && (
          <Badge tone={o.status === 'cancelled' ? 'red' : 'neutral'}>
            {o.status === 'cancelled' ? (o.notes?.includes('Cancelled by customer') ? 'Cancelled by customer' : 'Cancelled') : 'Completed'}
          </Badge>
        )}
      </div>

      {!muted && (
        <div className="mt-3 flex flex-wrap gap-2">
          {onNext && nextLabel && (
            <Button size={kitchen ? 'lg' : 'md'} variant="primary" onClick={onNext} className="flex-1">
              {nextLabel}
            </Button>
          )}
          {onPaid && o.payment_status !== 'paid' && (
            <Button size={kitchen ? 'lg' : 'md'} variant="green" onClick={onPaid}>
              Mark paid
            </Button>
          )}
          {onCancel && (
            <Button size={kitchen ? 'lg' : 'md'} variant="danger" onClick={onCancel}>
              Cancel
            </Button>
          )}
        </div>
      )}
    </article>
  )
}
