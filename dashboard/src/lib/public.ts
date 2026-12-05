import { supabase } from './supabase'
import type { Booking, Order } from './types'

const FUNCTIONS = `${import.meta.env.VITE_SUPABASE_URL as string}/functions/v1`

export const WHATSAPP_LINE = '+263 71 349 6289'

export type PublicBusiness = {
  slug: string
  name: string
  kind: string
  about: string | null
  address: string | null
  opening_hours: string | null
  ecocash_merchant_code: string | null
  ecocash_merchant_name: string | null
  whatsapp_keyword: string | null
  languages: string[] | null
  delivery_fee_usd: number | string | null
  delivery_areas: string[] | null
}

export async function fetchPublicBusiness(slug: string): Promise<PublicBusiness | null> {
  const { data, error } = await supabase.rpc('business_public', { p_slug: slug })
  if (error) throw new Error(error.message)
  const rows = (data ?? []) as PublicBusiness[]
  return rows[0] ?? null
}

export type ChatOption = { id: string; title: string; description?: string }
export type ChatOptions = { kind: 'buttons' | 'list'; items: ChatOption[] }

export type ChatResponse = {
  routed: boolean
  business?: string
  reply: string | null
  /** Tappable answers for the question in `reply`, when the answer is one of a fixed set. */
  options?: ChatOptions | null
  handoff: boolean
  order: Order | null
  /** An appointment carries the stylist's name; a table booking has none. */
  booking: (Booking & { staff_name?: string | null }) | null
  error?: string
}

export async function sendChat(slug: string, customerRef: string, text: string): Promise<ChatResponse> {
  const res = await fetch(`${FUNCTIONS}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ channel: 'web', business: slug, customer_ref: customerRef, text }),
  })
  const body = (await res.json().catch(() => ({}))) as Partial<ChatResponse>
  if (!res.ok) throw new Error(body.error ?? `Chat service returned ${res.status}`)
  return body as ChatResponse
}

export type PolledMessage = { id: number; role: 'staff' | 'ai'; body: string; created_at: string }

export type PollResponse = {
  messages: PolledMessage[]
  status: 'ai' | 'handoff' | 'human' | 'closed' | null
  handoff_reason?: string | null
  last_id: number
}

export async function pollMessages(slug: string, customerRef: string, afterId: number): Promise<PollResponse> {
  const res = await fetch(`${FUNCTIONS}/widget-messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug, customer_ref: customerRef, after_id: afterId }),
  })
  if (!res.ok) throw new Error(`Polling returned ${res.status}`)
  return (await res.json()) as PollResponse
}

const REF_KEY = 'bvunza.customer_ref'

/** One random id per browser, kept in localStorage when that's allowed. */
export function customerRef(): string {
  let ref: string | null = null
  try {
    ref = localStorage.getItem(REF_KEY)
  } catch {
    /* storage blocked */
  }
  if (!ref || !ref.startsWith('web-')) {
    const rand = crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 20) : Math.random().toString(36).slice(2, 14)
    ref = `web-${rand}`
    try {
      localStorage.setItem(REF_KEY, ref)
    } catch {
      /* storage blocked: the id lives for this page load only */
    }
  }
  return ref
}

export function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

export function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage blocked */
  }
}
