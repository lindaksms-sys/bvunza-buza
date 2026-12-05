export type Business = {
  id: string
  slug: string
  name: string
  kind: 'restaurant' | 'salon' | 'shop' | 'clinic' | 'other'
  about: string | null
  address: string | null
  opening_hours: string | null
  phone: string | null
  ecocash_merchant_code: string | null
  ecocash_merchant_name: string | null
  delivery_fee_usd: number | string | null
  delivery_areas: string[] | null
  table_capacity: number | null
  languages: string[]
  whatsapp_keyword: string | null
  active: boolean
  /** Opening hours keyed by ISO weekday ('1' is Monday); a missing day is closed. */
  hours: Record<string, [string, string]> | null
}

export const isSalon = (b: Business | null | undefined) => b?.kind === 'salon'

export type Staff = {
  id: string
  business_id: string
  name: string
  active: boolean
  sort: number
  created_at: string
}

export type Membership = { role: 'owner' | 'staff'; business: Business }

export type OrderItem = {
  menu_item_id?: string
  name: string
  qty: number
  unit_price_usd: number
  line_total_usd: number
}

export type OrderStatus = 'new' | 'preparing' | 'ready' | 'completed' | 'cancelled'

export type Order = {
  id: string
  business_id: string
  conversation_id: string | null
  order_number: number
  customer_name: string | null
  customer_ref: string | null
  fulfilment: 'pickup' | 'delivery'
  delivery_address: string | null
  items: OrderItem[]
  subtotal_usd: number | string
  delivery_fee_usd: number | string
  total_usd: number | string
  payment_method: 'ecocash' | 'cash'
  payment_status: 'unpaid' | 'paid'
  status: OrderStatus
  notes: string | null
  created_at: string
  updated_at: string
}

export type BookingStatus = 'confirmed' | 'seated' | 'cancelled' | 'no_show'

export type Booking = {
  id: string
  business_id: string
  conversation_id: string | null
  customer_name: string
  customer_ref: string | null
  party_size: number
  booking_at: string
  status: BookingStatus
  notes: string | null
  created_at: string
  staff_id: string | null
  menu_item_id: string | null
  service_name: string | null
  ends_at: string | null
}

export type ConversationStatus = 'ai' | 'handoff' | 'human' | 'closed'

export type Conversation = {
  id: string
  business_id: string
  channel: 'whatsapp' | 'web'
  customer_ref: string
  customer_name: string | null
  language: string | null
  status: ConversationStatus
  handoff_reason: string | null
  last_message_at: string | null
  created_at: string
}

export type Message = {
  id: number
  conversation_id: string
  business_id: string
  role: 'customer' | 'ai' | 'staff' | 'system'
  body: string
  created_at: string
}

export type MenuItem = {
  id: string
  business_id: string
  category: string
  name: string
  name_sn: string | null
  name_nd: string | null
  description: string | null
  price_usd: number | string
  tags: string[] | null
  available: boolean
  sort: number | null
  created_at: string
  /** How long a salon service takes, in minutes. Null for dishes. */
  duration_min: number | null
}

export type AuditRow = {
  id: number
  business_id: string | null
  conversation_id: string | null
  model: string | null
  language: string | null
  latency_ms: number | null
  tools_called: string[] | null
  guardrail_flags: string[] | null
  ok: boolean | null
  error: string | null
  created_at: string
}
