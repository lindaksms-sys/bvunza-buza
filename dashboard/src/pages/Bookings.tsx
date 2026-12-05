import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useBusiness } from '../app/BusinessProvider'
import { useRealtime, applyChange } from '../lib/realtime'
import { chime } from '../lib/chime'
import { fmtDuration, fmtLongDay, fmtTime, harareDateKey, harareDayStart } from '../lib/format'
import { isSalon, type Booking, type BookingStatus, type Staff } from '../lib/types'
import { Badge, Button, ConfirmDialog, EmptyState, ErrorBox, Loading, PageTitle, type Tone } from '../components/ui'

const statusLabel: Record<BookingStatus, { label: string; tone: Tone }> = {
  confirmed: { label: 'Confirmed', tone: 'green' },
  seated: { label: 'Seated', tone: 'clay' },
  cancelled: { label: 'Cancelled', tone: 'red' },
  no_show: { label: 'No show', tone: 'neutral' },
}

/** A salon's customer is booked, then in the chair; nobody is seated at a table. */
const salonStatusLabel: Record<BookingStatus, { label: string; tone: Tone }> = {
  confirmed: { label: 'Booked', tone: 'green' },
  seated: { label: 'In the chair', tone: 'clay' },
  cancelled: { label: 'Cancelled', tone: 'red' },
  no_show: { label: 'No show', tone: 'neutral' },
}

const WINDOW_MS = 90 * 60_000

export function Bookings() {
  const { business } = useBusiness()
  const [bookings, setBookings] = useState<Booking[]>([])
  const [staff, setStaff] = useState<Staff[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [cancelId, setCancelId] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!business) return
    setLoading(true)
    setError(null)
    const from = harareDayStart(0).toISOString()
    const to = harareDayStart(8).toISOString()
    const [{ data, error }, { data: staffRows }] = await Promise.all([
      supabase.from('bookings').select('*').eq('business_id', business.id).gte('booking_at', from).lt('booking_at', to).order('booking_at'),
      // Stylists are looked up by id when rendering, so a realtime row needs no join.
      supabase.from('staff').select('*').eq('business_id', business.id).order('sort'),
    ])
    if (error) setError(error.message)
    else setBookings((data ?? []) as Booking[])
    setStaff((staffRows ?? []) as Staff[])
    setLoading(false)
  }, [business])

  useEffect(() => {
    void load()
  }, [load])

  useRealtime<Booking>('bookings', business?.id, (payload) => {
    if (payload.eventType === 'INSERT' && payload.new.status === 'confirmed') chime()
    setBookings((prev) => applyChange(prev, payload).sort((a, b) => a.booking_at.localeCompare(b.booking_at)))
  })

  const stylistName = (b: Booking) => staff.find((s) => s.id === b.staff_id)?.name ?? null

  const setStatus = async (id: string, status: BookingStatus) => {
    setBookings((prev) => prev.map((b) => (b.id === id ? { ...b, status } : b)))
    const { error } = await supabase.from('bookings').update({ status }).eq('id', id)
    if (error) {
      setError(error.message)
      void load()
    }
  }

  const days = useMemo(() => {
    const from = harareDayStart(0).getTime()
    const to = harareDayStart(8).getTime()
    const groups = new Map<string, Booking[]>()
    for (const b of bookings) {
      const t = new Date(b.booking_at).getTime()
      if (t < from || t >= to) continue
      const key = harareDateKey(b.booking_at)
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push(b)
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [bookings])

  const seatsAround = (b: Booking) => {
    const t = new Date(b.booking_at).getTime()
    return bookings
      .filter((x) => (x.status === 'confirmed' || x.status === 'seated') && Math.abs(new Date(x.booking_at).getTime() - t) <= WINDOW_MS)
      .reduce((s, x) => s + x.party_size, 0)
  }

  if (!business) return null
  const salon = isSalon(business)
  const labels = salon ? salonStatusLabel : statusLabel
  const capacity = salon ? 0 : (business.table_capacity ?? 0)
  const todayKey = harareDateKey()
  const live = (list: Booking[]) => list.filter((b) => b.status === 'confirmed' || b.status === 'seated')

  return (
    <div>
      <PageTitle title={salon ? 'Appointments' : 'Bookings'}>
        <span className="text-ink-soft">Today and the next 7 days</span>
      </PageTitle>

      {error && (
        <div className="mb-4">
          <ErrorBox message={error} onRetry={load} />
        </div>
      )}

      {loading && !bookings.length ? (
        <Loading label="Loading bookings" />
      ) : days.length === 0 ? (
        <EmptyState
          title={salon ? 'No appointments in the next week' : 'No bookings in the next week'}
          hint={
            salon
              ? "Appointments booked through the chat show up here as they're confirmed."
              : "Table bookings made through the chat show up here as they're confirmed."
          }
        />
      ) : (
        <div className="space-y-8">
          {days.map(([key, list]) => (
            <section key={key} aria-label={fmtLongDay(list[0].booking_at)}>
              <h2 className="text-xl font-bold mb-3 flex items-baseline gap-2">
                {fmtLongDay(list[0].booking_at)}
                {key === todayKey && <Badge tone="clay">Today</Badge>}
                <span className="text-ink-soft text-base font-semibold">
                  {salon
                    ? `${live(list).length} ${live(list).length === 1 ? 'appointment' : 'appointments'}`
                    : `${live(list).reduce((s, b) => s + b.party_size, 0)} guests`}
                </span>
              </h2>
              <div className="grid gap-3 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
                {list.map((b) => {
                  const used = seatsAround(b)
                  const over = capacity > 0 && used > capacity
                  const st = labels[b.status]
                  const stylist = stylistName(b)
                  return (
                    <article key={b.id} className={`rounded-2xl bg-paper border border-line p-4 ${b.status === 'cancelled' || b.status === 'no_show' ? 'opacity-60' : ''}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-3xl font-extrabold leading-none text-green tabular-nums">
                            {fmtTime(b.booking_at)}
                            {salon && <span className="text-lg font-bold text-ink-soft"> to {fmtTime(b.ends_at ?? b.booking_at)}</span>}
                          </p>
                          <p className="mt-1 text-lg font-semibold">{b.customer_name}</p>
                        </div>
                        <div className="text-right">
                          {salon ? (
                            <>
                              <p className="text-lg font-bold leading-tight">{b.service_name ?? 'Appointment'}</p>
                              {b.ends_at && (
                                <p className="text-sm text-ink-soft">
                                  {fmtDuration((new Date(b.ends_at).getTime() - new Date(b.booking_at).getTime()) / 60_000)}
                                </p>
                              )}
                              <div className="mt-1 flex flex-wrap justify-end gap-1">
                                {stylist && <Badge tone="green">{stylist}</Badge>}
                                <Badge tone={st.tone}>{st.label}</Badge>
                              </div>
                            </>
                          ) : (
                            <>
                              <p className="text-2xl font-bold tabular-nums">
                                {b.party_size}
                                <span className="text-base font-semibold text-ink-soft"> {b.party_size === 1 ? 'guest' : 'guests'}</span>
                              </p>
                              <Badge tone={st.tone}>{st.label}</Badge>
                            </>
                          )}
                        </div>
                      </div>
                      {b.notes && <p className="mt-2 text-ink-soft italic">“{b.notes}”</p>}
                      {capacity > 0 && (
                        <p className={`mt-2 text-sm ${over ? 'text-red font-semibold' : 'text-ink-soft'}`}>
                          {used} of {capacity} seats taken around {fmtTime(b.booking_at)}
                          {over ? ', over capacity' : ''}
                        </p>
                      )}
                      {b.status === 'confirmed' && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button variant="green" onClick={() => setStatus(b.id, 'seated')} className="flex-1">
                            {salon ? 'Arrived' : 'Seated'}
                          </Button>
                          <Button onClick={() => setStatus(b.id, 'no_show')}>No show</Button>
                          <Button variant="danger" onClick={() => setCancelId(b.id)}>
                            Cancel
                          </Button>
                        </div>
                      )}
                      {b.status === 'seated' && (
                        <div className="mt-3">
                          <Button size="sm" variant="ghost" onClick={() => setStatus(b.id, 'confirmed')}>
                            {salon ? 'Undo arrived' : 'Undo seated'}
                          </Button>
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={cancelId !== null}
        title={salon ? 'Cancel this appointment?' : 'Cancel this booking?'}
        body={
          salon
            ? "The time will be freed for other customers. The customer won't be told automatically."
            : "The table will be freed for other guests. The customer won't be told automatically."
        }
        confirmLabel={salon ? 'Cancel the appointment' : 'Cancel the booking'}
        onCancel={() => setCancelId(null)}
        onConfirm={() => {
          if (cancelId) void setStatus(cancelId, 'cancelled')
          setCancelId(null)
        }}
      />
    </div>
  )
}
