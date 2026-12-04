import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { supabase } from '../lib/supabase'
import { useBusiness } from '../app/BusinessProvider'
import { useRealtime, applyChange } from '../lib/realtime'
import { sendWhatsApp } from '../lib/n8n'
import { fmtDateTime, fmtTime, timeAgo } from '../lib/format'
import type { Conversation, ConversationStatus, Message } from '../lib/types'
import { Badge, Button, EmptyState, ErrorBox, Loading, PageTitle, type Tone } from '../components/ui'

const statusMeta: Record<ConversationStatus, { label: string; tone: Tone }> = {
  ai: { label: 'AI replying', tone: 'green' },
  handoff: { label: 'Needs a person', tone: 'red' },
  human: { label: 'Staff replying', tone: 'clay' },
  closed: { label: 'Closed', tone: 'neutral' },
}

function ChannelIcon({ channel }: { channel: Conversation['channel'] }) {
  if (channel === 'whatsapp') {
    return (
      <span className="inline-grid h-8 w-8 shrink-0 place-items-center rounded-full bg-green-soft text-green font-bold text-sm" title="WhatsApp" aria-label="WhatsApp">
        W
      </span>
    )
  }
  return (
    <span className="inline-grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sand text-ink-soft font-bold text-sm" title="Web chat" aria-label="Web chat">
      @
    </span>
  )
}

function sortConversations(list: Conversation[]) {
  return list.slice().sort((a, b) => {
    const ah = a.status === 'handoff' ? 0 : 1
    const bh = b.status === 'handoff' ? 0 : 1
    if (ah !== bh) return ah - bh
    return (b.last_message_at ?? b.created_at).localeCompare(a.last_message_at ?? a.created_at)
  })
}

export function Inbox() {
  const { business } = useBusiness()
  const { conversationId } = useParams()
  const navigate = useNavigate()
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!business) return
    setLoading(true)
    setError(null)
    const { data, error } = await supabase
      .from('conversations')
      .select('*')
      .eq('business_id', business.id)
      .order('last_message_at', { ascending: false })
      .limit(200)
    if (error) setError(error.message)
    else setConversations(sortConversations((data ?? []) as Conversation[]))
    setLoading(false)
  }, [business])

  useEffect(() => {
    void load()
  }, [load])

  useRealtime<Conversation>('conversations', business?.id, (payload) => {
    setConversations((prev) => sortConversations(applyChange(prev, payload)))
  })

  const current = useMemo(() => conversations.find((c) => c.id === conversationId) ?? null, [conversations, conversationId])

  if (!business) return null

  const list = (
    <div className="space-y-2">
      {conversations.length === 0 && !loading && (
        <EmptyState title="No chats yet" hint="Conversations from WhatsApp and the web chat will appear here." />
      )}
      {conversations.map((c) => {
        const meta = statusMeta[c.status]
        const active = c.id === conversationId
        return (
          <Link
            key={c.id}
            to={`/inbox/${c.id}`}
            className={`flex gap-3 rounded-2xl border p-3 transition-colors ${
              active ? 'border-clay bg-clay-soft/40' : c.status === 'handoff' ? 'border-red/50 bg-red-soft/40 hover:bg-red-soft/60' : 'border-line bg-paper hover:border-ink-soft'
            }`}
          >
            <ChannelIcon channel={c.channel} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-semibold truncate">{c.customer_name || c.customer_ref}</p>
                <span className="text-sm text-ink-soft shrink-0">{timeAgo(c.last_message_at ?? c.created_at)}</span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Badge tone={meta.tone}>{meta.label}</Badge>
                {c.status === 'handoff' && c.handoff_reason && <span className="text-sm text-red truncate">{c.handoff_reason}</span>}
              </div>
            </div>
          </Link>
        )
      })}
    </div>
  )

  return (
    <div>
      <PageTitle title="Inbox">
        {conversations.some((c) => c.status === 'handoff') && (
          <Badge tone="red">{conversations.filter((c) => c.status === 'handoff').length} waiting for a person</Badge>
        )}
      </PageTitle>

      {error && (
        <div className="mb-4">
          <ErrorBox message={error} onRetry={load} />
        </div>
      )}

      {loading && !conversations.length ? (
        <Loading label="Loading chats" />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
          <aside className={`${conversationId ? 'hidden lg:block' : ''}`} aria-label="Conversations">
            {list}
          </aside>
          <section className={`${conversationId ? '' : 'hidden lg:block'}`} aria-label="Conversation">
            {current ? (
              <Thread key={current.id} conversation={current} businessId={business.id} onBack={() => navigate('/inbox')} onError={setError} />
            ) : conversationId ? (
              <EmptyState title="That chat isn't here" hint="It may belong to another business or have been removed." />
            ) : (
              <div className="hidden lg:block">
                <EmptyState title="Pick a chat to read it" hint="Chats that need a person are pinned at the top in red." />
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

function Thread({
  conversation: c,
  businessId,
  onBack,
  onError,
}: {
  conversation: Conversation
  businessId: string
  onBack: () => void
  onError: (m: string) => void
}) {
  const [messages, setMessages] = useState<Message[]>([])
  const [loading, setLoading] = useState(true)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendNote, setSendNote] = useState<string | null>(null)
  const bottom = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase.from('messages').select('*').eq('conversation_id', c.id).order('created_at').limit(500)
    if (error) onError(error.message)
    else setMessages((data ?? []) as Message[])
    setLoading(false)
  }, [c.id, onError])

  useEffect(() => {
    void load()
  }, [load])

  useRealtime<Message>('messages', businessId, (payload) => {
    if (payload.eventType === 'INSERT' && (payload.new as Message).conversation_id === c.id) {
      setMessages((prev) => (prev.some((m) => m.id === (payload.new as Message).id) ? prev : [...prev, payload.new as Message]))
    }
  })

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [messages.length])

  const setStatus = async (status: ConversationStatus) => {
    const patch: Partial<Conversation> = { status }
    if (status === 'ai') patch.handoff_reason = null
    const { error } = await supabase.from('conversations').update(patch).eq('id', c.id)
    if (error) onError(error.message)
  }

  const send = async (e: FormEvent) => {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    setSending(true)
    setSendNote(null)
    const { data, error } = await supabase
      .from('messages')
      .insert({ conversation_id: c.id, business_id: businessId, role: 'staff', body: text })
      .select()
      .single()
    if (error) {
      onError(error.message)
      setSending(false)
      return
    }
    setMessages((prev) => (prev.some((m) => m.id === (data as Message).id) ? prev : [...prev, data as Message]))
    setDraft('')
    const patch: Partial<Conversation> = { last_message_at: new Date().toISOString() }
    if (c.status === 'handoff') patch.status = 'human'
    await supabase.from('conversations').update(patch).eq('id', c.id)
    if (c.channel === 'whatsapp') {
      const result = await sendWhatsApp(c.customer_ref, text)
      if (result === 'failed') setSendNote('Saved here, but WhatsApp delivery failed. Check the n8n webhook.')
      else if (result === 'skipped') setSendNote('Saved here. WhatsApp sending isn’t connected yet.')
    }
    setSending(false)
  }

  const meta = statusMeta[c.status]

  return (
    <div className="rounded-2xl bg-paper border border-line flex flex-col h-[calc(100vh-13rem)] min-h-[28rem]">
      <header className="flex flex-wrap items-center gap-3 border-b border-line p-3">
        <Button size="sm" variant="ghost" className="lg:hidden" onClick={onBack}>
          Back
        </Button>
        <ChannelIcon channel={c.channel} />
        <div className="min-w-0 flex-1">
          <p className="font-bold truncate">{c.customer_name || c.customer_ref}</p>
          <p className="text-sm text-ink-soft truncate">
            {c.customer_name ? `${c.customer_ref} · ` : ''}
            {c.channel === 'whatsapp' ? 'WhatsApp' : 'Web chat'}
            {c.language ? ` · ${c.language.toUpperCase()}` : ''}
          </p>
        </div>
        <Badge tone={meta.tone}>{meta.label}</Badge>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          {c.status !== 'human' && c.status !== 'closed' && (
            <Button size="sm" variant="primary" onClick={() => setStatus('human')}>
              Take over
            </Button>
          )}
          {c.status !== 'ai' && (
            <Button size="sm" variant="green" onClick={() => setStatus('ai')}>
              Hand back to AI
            </Button>
          )}
          {c.status !== 'closed' && (
            <Button size="sm" onClick={() => setStatus('closed')}>
              Close
            </Button>
          )}
        </div>
      </header>

      {c.status === 'handoff' && c.handoff_reason && (
        <p className="bg-red-soft text-red px-4 py-2 text-sm font-semibold">Handed over: {c.handoff_reason}</p>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-2">
        {loading && !messages.length ? (
          <Loading label="Loading messages" />
        ) : (
          messages.map((m) => <Bubble key={m.id} m={m} />)
        )}
        <div ref={bottom} />
      </div>

      <form onSubmit={send} className="border-t border-line p-3">
        {sendNote && <p className="text-sm text-amber-deep mb-2">{sendNote}</p>}
        <div className="flex gap-2">
          <input
            className="flex-1 rounded-xl border border-line bg-cream px-3 py-2 focus:border-green"
            placeholder={c.status === 'closed' ? 'Reopen by replying' : 'Reply as staff'}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Reply"
          />
          <Button type="submit" variant="primary" disabled={sending || !draft.trim()}>
            {sending ? 'Sending' : 'Send'}
          </Button>
        </div>
        <p className="mt-2 text-xs text-ink-soft">
          Replies are saved to the chat. {c.channel === 'whatsapp' ? 'WhatsApp delivery goes through the n8n webhook.' : 'The customer sees them in the web chat.'}
        </p>
      </form>
    </div>
  )
}

function Bubble({ m }: { m: Message }) {
  if (m.role === 'system') {
    return (
      <p className="text-center text-xs text-ink-soft py-1" title={fmtDateTime(m.created_at)}>
        {m.body}
      </p>
    )
  }
  const mine = m.role === 'staff' || m.role === 'ai'
  const style =
    m.role === 'customer'
      ? 'bg-sand text-ink rounded-br-2xl rounded-tr-2xl rounded-tl-2xl'
      : m.role === 'ai'
        ? 'bg-green-soft text-ink rounded-bl-2xl rounded-tl-2xl rounded-tr-2xl'
        : 'bg-clay text-paper rounded-bl-2xl rounded-tl-2xl rounded-tr-2xl'
  return (
    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[80%] px-4 py-2 ${style}`}>
        <p className={`text-xs font-semibold mb-0.5 ${m.role === 'staff' ? 'text-paper/80' : 'text-ink-soft'}`}>
          {m.role === 'customer' ? 'Customer' : m.role === 'ai' ? 'AI' : 'Staff'} · {fmtTime(m.created_at)}
        </p>
        <p className="whitespace-pre-wrap break-words">{m.body}</p>
      </div>
    </div>
  )
}
