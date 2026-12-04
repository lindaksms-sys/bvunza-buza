import { useEffect, useRef } from 'react'
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { supabase } from './supabase'

type Row = { id: string | number }

/** Subscribe to every change on one table for one business while the component is mounted. */
export function useRealtime<T extends Row>(
  table: string,
  businessId: string | undefined,
  onChange: (payload: RealtimePostgresChangesPayload<T>) => void,
) {
  const handler = useRef(onChange)
  handler.current = onChange

  useEffect(() => {
    if (!businessId) return
    const channel = supabase
      .channel(`${table}:${businessId}`)
      .on<T>(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `business_id=eq.${businessId}` },
        (payload) => handler.current(payload),
      )
      .subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [table, businessId])
}

/** Apply an insert, update or delete payload to a list of rows keyed by id. */
export function applyChange<T extends Row>(list: T[], payload: RealtimePostgresChangesPayload<T>): T[] {
  if (payload.eventType === 'DELETE') {
    const id = (payload.old as Partial<T>).id
    return list.filter((r) => r.id !== id)
  }
  const row = payload.new as T
  const idx = list.findIndex((r) => r.id === row.id)
  if (idx === -1) return [row, ...list]
  const next = list.slice()
  next[idx] = { ...next[idx], ...row }
  return next
}
