import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { fmtDateTime, fmtDuration, fmtTime, money } from '../lib/format'
import {
  customerRef,
  fetchPublicBusiness,
  pollMessages,
  readJson,
  sendChat,
  writeJson,
  type ChatOptions,
  type PublicBusiness,
} from '../lib/public'
import type { Booking, Order } from '../lib/types'
import { Button, Loading } from '../components/ui'

type ChatMsg = {
  id: string
  role: 'customer' | 'ai' | 'staff' | 'system'
  body: string
  at: string
  order?: Order | null
  booking?: ChatBooking | null
  options?: ChatOptions | null
  failed?: boolean
}

type ChatBooking = Booking & { staff_name?: string | null }

type Saved = { messages: ChatMsg[]; handoff: boolean; lastId: number | null }

const restaurantChips = [
  { label: 'Ndiratidzei menu', text: 'Ndiratidzei menu' },
  { label: 'Ngicela imenyu', text: 'Ngicela imenyu' },
  { label: 'Show me the menu', text: 'Show me the menu' },
  { label: 'Book a table', text: 'I would like to book a table' },
  { label: 'Talk to a person', text: 'I would like to talk to a person please' },
]

const salonChips = [
  { label: 'Our services', text: 'What services do you offer?' },
  { label: 'Book an appointment', text: 'I would like to book an appointment' },
  { label: 'Talk to a person', text: 'I would like to talk to a person please' },
]

const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

export function Chat() {
  const { slug = '' } = useParams()
  const ref = useMemo(() => customerRef(), [])
  const storeKey = `bvunza.chat.${slug}`
  const saved = useMemo(() => readJson<Saved>(storeKey), [storeKey])

  const [business, setBusiness] = useState<PublicBusiness | null | undefined>(undefined)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMsg[]>(saved?.messages ?? [])
  const [handoff, setHandoff] = useState<boolean>(saved?.handoff ?? false)
  const [lastId, setLastId] = useState<number | null>(saved?.lastId ?? null)
  const [draft, setDraft] = useState('')
  const [typing, setTyping] = useState(false)
  const bottom = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    fetchPublicBusiness(slug)
      .then((b) => {
        if (active) setBusiness(b)
      })
      .catch((e: Error) => {
        if (active) setLoadError(e.message)
      })
    return () => {
      active = false
    }
  }, [slug])

  useEffect(() => {
    document.title = business ? `${business.name} chat` : 'Bvunza Buza chat'
  }, [business])

  useEffect(() => {
    writeJson(storeKey, { messages: messages.slice(-80), handoff, lastId } satisfies Saved)
  }, [messages, handoff, lastId, storeKey])

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [messages.length, typing])

  const push = useCallback((m: Omit<ChatMsg, 'id' | 'at'> & Partial<Pick<ChatMsg, 'id' | 'at'>>) => {
    setMessages((prev) => [...prev, { id: m.id ?? uid(), at: m.at ?? new Date().toISOString(), ...m }])
  }, [])

  // While staff are handling the chat, look for their replies every 5 seconds.
  useEffect(() => {
    if (!handoff || !business) return
    let stop = false
    let known = lastId
    const tick = async () => {
      try {
        const r = await pollMessages(slug, ref, known ?? 0)
        if (stop) return
        if (known === null) {
          // First poll after a handover: sync the cursor without re-showing old AI replies.
          known = r.last_id
          setLastId(r.last_id)
          return
        }
        for (const m of r.messages) {
          push({ id: `srv-${m.id}`, role: m.role, body: m.body, at: m.created_at })
        }
        if (r.last_id > known) {
          known = r.last_id
          setLastId(r.last_id)
        }
        if (r.status === 'ai' || r.status === 'closed') {
          setHandoff(false)
          push({ role: 'system', body: 'The assistant is back. Ask away.' })
        }
      } catch {
        /* try again on the next tick */
      }
    }
    void tick()
    const t = setInterval(tick, 5000)
    return () => {
      stop = true
      clearInterval(t)
    }
    // lastId is tracked in `known` so a cursor update doesn't restart the loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handoff, business, slug, ref])

  const send = async (text: string) => {
    const clean = text.trim()
    if (!clean || typing || !business) return
    setDraft('')
    push({ role: 'customer', body: clean })
    setTyping(true)
    try {
      const r = await sendChat(slug, ref, clean)
      if (r.reply) {
        push({ role: 'ai', body: r.reply, order: r.order, booking: r.booking, options: r.options ?? null })
      }
      if (r.handoff && !handoff) {
        setHandoff(true)
        setLastId(null)
        if (!r.reply) push({ role: 'system', body: 'A staff member will reply here shortly.' })
      } else if (r.handoff && !r.reply) {
        // Already with staff: nothing to show until they answer.
      }
    } catch (e) {
      push({ role: 'system', body: `Couldn’t send that. ${(e as Error).message}. Check your connection and try again.`, failed: true })
    } finally {
      setTyping(false)
      inputRef.current?.focus()
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void send(draft)
  }

  if (loadError) {
    return (
      <Centre>
        <p className="text-lg font-semibold">The chat couldn’t load.</p>
        <p className="text-ink-soft">{loadError}</p>
        <Button className="mt-4" onClick={() => location.reload()}>
          Try again
        </Button>
      </Centre>
    )
  }
  if (business === undefined) return <Loading label="Opening the chat" full />
  if (business === null) {
    return (
      <Centre>
        <p className="text-lg font-semibold">We can’t find that business.</p>
        <p className="text-ink-soft">Check the link or scan the QR code again.</p>
      </Centre>
    )
  }

  return (
    <div className="h-dvh flex flex-col bg-cream">
      <header className="bg-paper border-b border-line px-4 py-3 shrink-0">
        <div className="mx-auto max-w-2xl flex items-center gap-3">
          <span className="h-10 w-10 shrink-0 rounded-xl bg-clay text-paper grid place-items-center font-extrabold text-xl" aria-hidden>
            {business.name.charAt(0)}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold leading-tight truncate">{business.name}</h1>
            <p className="text-sm text-ink-soft leading-tight">Chat in Shona, Ndebele or English</p>
          </div>
          <span
            className={`shrink-0 inline-flex items-center gap-1.5 text-xs font-semibold ${handoff ? 'text-clay-deep' : 'text-green'}`}
          >
            <span className={`h-2 w-2 rounded-full ${handoff ? 'bg-clay' : 'bg-green animate-pulse-dot'}`} aria-hidden />
            {handoff ? 'Staff' : 'Assistant'}
          </span>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto max-w-2xl space-y-3">
          {messages.length === 0 && (
            <div className="rounded-2xl bg-paper border border-line p-4">
              <p className="font-semibold">Mhoro! Salibonani! Hello!</p>
              <p className="text-ink-soft mt-1">
                {business.kind === 'salon'
                  ? 'Ask about our services or book an appointment. Write in whichever language you like.'
                  : 'Ask about the menu, place an order or book a table. Write in whichever language you like.'}
              </p>
              {business.opening_hours && <p className="text-sm text-ink-soft mt-2">Open: {business.opening_hours}</p>}
            </div>
          )}
          {messages.map((m, i) => (
            <div key={m.id}>
              <Bubble m={m} business={business} />
              {i === messages.length - 1 && m.role === 'ai' && !typing && m.options?.items.length ? (
                <Options options={m.options} onPick={(t) => void send(t)} />
              ) : null}
            </div>
          ))}
          {typing && (
            <div className="flex justify-start" aria-live="polite" aria-label="The assistant is typing">
              <div className="rounded-2xl rounded-bl-md bg-paper border border-line px-4 py-3 inline-flex gap-1.5">
                <Dot delay="0s" />
                <Dot delay="0.15s" />
                <Dot delay="0.3s" />
              </div>
            </div>
          )}
          {handoff && !typing && (
            <p className="text-center text-sm text-ink-soft">A staff member will reply here shortly. Keep this page open.</p>
          )}
          <div ref={bottom} />
        </div>
      </div>

      <div className="shrink-0 bg-paper border-t border-line">
        <div className="mx-auto max-w-2xl px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div
            className="flex gap-2 overflow-x-auto pb-2 -mx-4 px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="group"
            aria-label="Quick starts"
          >
            {(business.kind === 'salon' ? salonChips : restaurantChips).map((c) => (
              <button
                key={c.label}
                type="button"
                disabled={typing}
                onClick={() => send(c.text)}
                className="shrink-0 rounded-full border border-green/40 bg-green-soft/60 text-green px-3 py-1.5 text-sm font-semibold hover:bg-green-soft disabled:opacity-50"
              >
                {c.label}
              </button>
            ))}
          </div>
          <form onSubmit={submit} className="flex gap-2">
            <input
              ref={inputRef}
              className="flex-1 rounded-xl border border-line bg-cream px-3 py-3 text-base focus:border-green"
              placeholder="Type your message"
              aria-label="Your message"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              autoComplete="off"
              enterKeyHint="send"
            />
            <Button type="submit" variant="primary" size="lg" disabled={typing || !draft.trim()}>
              Send
            </Button>
          </form>
          <p className="mt-2 text-xs text-ink-soft">Please don’t share ID numbers, card numbers or PINs.</p>
          <p className="mt-1 text-[11px] text-ink-soft/80">
            Powered by Bvunza Buza on CAIMEX.{' '}
            <Link to={`/poster/${slug}`} className="underline underline-offset-2">
              Poster
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}

function Centre({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-dvh grid place-items-center p-6 text-center">
      <div>{children}</div>
    </main>
  )
}

/** The model sometimes writes **bold** the WhatsApp way. Show it bold instead of with asterisks. */
function renderBold(text: string): ReactNode {
  const parts = text.split(/\*\*(.+?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((p, i) => (i % 2 === 1 ? <strong key={i}>{p}</strong> : p))
}

/** Tappable answers under the assistant's latest question, the web twin of WhatsApp buttons. */
function Options({ options, onPick }: { options: ChatOptions; onPick: (text: string) => void }) {
  return (
    <div className="mt-2 flex flex-wrap gap-2 pl-1" role="group" aria-label="Tap an answer">
      {options.items.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onPick(o.title)}
          className="rounded-full border-2 border-clay/50 bg-paper px-4 py-2 text-sm font-semibold text-clay-deep hover:bg-clay hover:text-paper hover:border-clay"
        >
          {o.title}
          {o.description ? <span className="ml-1.5 font-normal opacity-70">{o.description}</span> : null}
        </button>
      ))}
    </div>
  )
}

function Dot({ delay }: { delay: string }) {
  return <span className="h-2 w-2 rounded-full bg-ink-soft animate-pulse-dot" style={{ animationDelay: delay }} aria-hidden />
}

function Bubble({ m, business }: { m: ChatMsg; business: PublicBusiness }) {
  if (m.role === 'system') {
    return (
      <p className={`text-center text-sm px-4 ${m.failed ? 'text-red' : 'text-ink-soft'}`}>{m.body}</p>
    )
  }
  const mine = m.role === 'customer'
  return (
    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div className="max-w-[85%] space-y-2">
        <div
          className={`px-4 py-2.5 rounded-2xl ${
            mine ? 'bg-clay text-paper rounded-br-md' : m.role === 'staff' ? 'bg-green text-paper rounded-bl-md' : 'bg-paper border border-line rounded-bl-md'
          }`}
        >
          {m.role === 'staff' && <p className="text-xs font-semibold text-paper/80 mb-0.5">Staff</p>}
          <p className="whitespace-pre-wrap break-words">{renderBold(m.body)}</p>
          <p className={`text-[11px] mt-1 ${mine || m.role === 'staff' ? 'text-paper/70' : 'text-ink-soft'}`}>{fmtTime(m.at)}</p>
        </div>
        {m.order && <Receipt order={m.order} business={business} />}
        {m.booking && <BookingCard booking={m.booking} />}
      </div>
    </div>
  )
}

function Receipt({ order: o, business }: { order: Order; business: PublicBusiness }) {
  const [copied, setCopied] = useState(false)
  const items = Array.isArray(o.items) ? o.items : []
  const code = business.ecocash_merchant_code
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code ?? '')
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* clipboard blocked: the code is still visible */
    }
  }
  return (
    <div className="rounded-2xl bg-paper border-2 border-clay/40 p-4">
      <div className="flex items-baseline justify-between">
        <p className="font-bold text-lg">Order #{o.order_number}</p>
        <p className="text-sm text-ink-soft">{o.fulfilment === 'delivery' ? 'Delivery' : 'Pickup'}</p>
      </div>
      <ul className="mt-2 space-y-1 text-sm">
        {items.map((it, i) => (
          <li key={i} className="flex justify-between gap-3">
            <span>
              {it.qty}× {it.name}
            </span>
            <span className="tabular-nums">{money(it.line_total_usd)}</span>
          </li>
        ))}
        {Number(o.delivery_fee_usd) > 0 && (
          <li className="flex justify-between gap-3 text-ink-soft">
            <span>Delivery</span>
            <span className="tabular-nums">{money(o.delivery_fee_usd)}</span>
          </li>
        )}
      </ul>
      <p className="mt-2 flex justify-between font-bold text-lg border-t border-line pt-2">
        <span>Total</span>
        <span className="tabular-nums">{money(o.total_usd)}</span>
      </p>
      {o.payment_method === 'ecocash' ? (
        <div className="mt-3 rounded-xl bg-green-soft/70 p-3">
          <p className="text-sm font-semibold text-green">Pay with EcoCash</p>
          <p className="text-sm text-ink-soft">
            Merchant code <span className="font-bold text-ink text-base tabular-nums">{code ?? 'see reply'}</span>
            {business.ecocash_merchant_name ? ` (${business.ecocash_merchant_name})` : ''}, amount{' '}
            <span className="font-bold text-ink">{money(o.total_usd)}</span>
          </p>
          {code && (
            <Button size="sm" variant="green" className="mt-2" onClick={copy}>
              {copied ? 'Copied' : 'Copy merchant code'}
            </Button>
          )}
        </div>
      ) : (
        <p className="mt-3 text-sm text-ink-soft">Pay cash on {o.fulfilment === 'delivery' ? 'delivery' : 'pickup'}.</p>
      )}
    </div>
  )
}

function BookingCard({ booking: b }: { booking: ChatBooking }) {
  if (b.service_name) {
    const minutes = b.ends_at ? (new Date(b.ends_at).getTime() - new Date(b.booking_at).getTime()) / 60_000 : 0
    return (
      <div className="rounded-2xl bg-paper border-2 border-green/40 p-4">
        <p className="font-bold text-lg">Appointment booked</p>
        <p className="mt-1 text-2xl font-extrabold text-green leading-tight">{fmtDateTime(b.booking_at)}</p>
        <p className="text-ink-soft">
          {b.service_name} with {b.staff_name ?? 'the salon'}
          {minutes > 0 && <span>, about {fmtDuration(minutes)}</span>}
        </p>
        <p className="text-ink-soft">for {b.customer_name}</p>
        {b.notes && <p className="text-sm text-ink-soft mt-1 italic">“{b.notes}”</p>}
      </div>
    )
  }
  return (
    <div className="rounded-2xl bg-paper border-2 border-green/40 p-4">
      <p className="font-bold text-lg">Table booked</p>
      <p className="mt-1 text-2xl font-extrabold text-green leading-tight">{fmtDateTime(b.booking_at)}</p>
      <p className="text-ink-soft">
        {b.party_size} {b.party_size === 1 ? 'guest' : 'guests'} for {b.customer_name}
      </p>
      {b.notes && <p className="text-sm text-ink-soft mt-1 italic">“{b.notes}”</p>}
    </div>
  )
}
