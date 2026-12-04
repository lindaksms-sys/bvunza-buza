# Bvunza Buza

Working rules: British English, no em dashes anywhere (UI copy, code comments, docs), no comma before "and", use contractions. Repo layout: `dashboard/` holds the staff dashboard (Build 1). The customer chat widget and poster (Build 2) live in the same Vite app under `/chat/:slug` and `/poster/:slug`.

## Shared context (already built and live, do not rebuild)

**Product:** Bvunza Buza ("ask" in Shona and Ndebele). A multi-business AI customer desk for Zimbabwean SMEs. Customers chat on WhatsApp or a web widget in Shona, Ndebele or English. The AI answers menu questions, takes orders, books tables and hands over to staff. Entry: Econet E-Novate Hackathon 2026, SME category, team "Bvunza Buza", OtherBrands Investments (Private) Limited trading as Kiscon Trading.

**Demo businesses**
- `kwa-gogo`: Kwa Gogo (Gogo's Kitchen), restaurant, the main demo. WhatsApp keyword `GOGO`. 15 menu items.
- `mai-tino-salon`: Mai Tino Hair Studio, salon, short clip only. WhatsApp keyword `TINO`.

**Supabase project:** `bvunza-buza`
- Project ref: `atnxrmfcmpslqsebyjgh`
- URL: `https://atnxrmfcmpslqsebyjgh.supabase.co`
- Publishable key (safe for the browser): `sb_publishable_QdngJmoETg3pcKty9qOQbg_udjXUDV0`
- Legacy anon key, if a library needs a JWT: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF0bnhybWZjbXBzbHFzZWJ5amdoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzNzA1NzcsImV4cCI6MjExMTk0NjU3N30.5NTYeTXPurhDZ3HAU-W0DlrPKqJpXORI9CvIZwHa56c`
- Never put the service role key or the CAIMEX key in frontend code. The CAIMEX key is stored in `private.secrets` and is only read by edge functions through `public.caimex_key()`.

**Tables (all in `public`, RLS on)**
| Table | Key columns |
|---|---|
| `businesses` | id, slug, name, kind, about, address, opening_hours, phone, ecocash_merchant_code, ecocash_merchant_name, delivery_fee_usd, delivery_areas[], table_capacity, languages[], whatsapp_keyword, active |
| `business_members` | business_id, user_id (auth.users), role `owner` or `staff` |
| `menu_items` | id, business_id, category, name, name_sn, name_nd, description, price_usd, tags[], available, sort |
| `conversations` | id, business_id, channel `whatsapp` or `web`, customer_ref, customer_name, language, status `ai` / `handoff` / `human` / `closed`, handoff_reason, last_message_at |
| `messages` | id (bigserial), conversation_id, business_id, role `customer` / `ai` / `staff` / `system`, body, options (jsonb: the tap choices offered with an AI reply, `{kind, items:[{id,title,description?}]}`), created_at |
| `orders` | id, business_id, conversation_id, order_number (starts at 101), customer_name, customer_ref, fulfilment `pickup` / `delivery`, delivery_address, items (jsonb: name, qty, unit_price_usd, line_total_usd), subtotal_usd, delivery_fee_usd, total_usd, payment_method `ecocash` / `cash`, payment_status `unpaid` / `paid`, status `new` / `preparing` / `ready` / `completed` / `cancelled`, notes, created_at, updated_at |
| `bookings` | id, business_id, conversation_id, customer_name, customer_ref, party_size, booking_at (timestamptz), status `confirmed` / `seated` / `cancelled` / `no_show`, notes |
| `ai_audit` | business_id, conversation_id, model, latency_ms, tools_called[], guardrail_flags[], ok, error, created_at |

RLS: a signed-in user can read and write rows only for businesses they're a member of (`public.is_member(business_id)`). Realtime is on for orders, bookings, messages, conversations and menu_items.

**Live AI endpoint:** `POST https://atnxrmfcmpslqsebyjgh.supabase.co/functions/v1/chat` (no auth header needed)

Request:
```json
{ "channel": "whatsapp" | "web", "business": "kwa-gogo" (optional), "customer_ref": "phone number or web session id", "customer_name": "optional", "text": "customer message" }
```
If `business` is missing, it routes by the first word of `text` (`GOGO`, `TINO`), then by the customer's last WhatsApp conversation.

Response:
```json
{ "routed": true, "business": "kwa-gogo", "reply": "text to send, or null when staff have taken over", "options": { "kind": "buttons" | "list", "items": [{ "id": "bb_1", "title": "Pickup" }] } | null, "handoff": false, "order": {...} | null, "booking": {...} | null }
```
`options` holds tappable answers when the question has a fixed set (menu category, dish with price as `description`, quantity, pickup or delivery, EcoCash or cash, confirm). Titles are at most 24 characters. WhatsApp sends them as reply buttons (`buttons`, 3 or fewer) or a list; the web widget shows chips. A tapped choice comes back as its title in `text`.
`404 { "routed": false }` means no business matched. Replies can take 5 to 15 seconds (model: DeepSeek V4 Flash, hosted in Zimbabwe on CAIMEX, fallback `caimex/auto`).

The endpoint already handles: redacting ID, card and PIN numbers; server-side prices; sold-out checks; table capacity; handover to staff; audit logging; and replying in the customer's language. A customer can cancel or change (address, pickup or delivery, payment method) their own order in the same chat while it's still `new`; once it's `preparing` or later the AI hands over to staff. Such changes append to `orders.notes` ("Cancelled by customer in chat at HH:MM", "Changed by customer in chat at HH:MM (...)") and add a `system` message to the conversation.

**Design direction for all screens:** warm, local and modern. Terracotta or clay accent, cream background, deep green secondary (think a Harare kitchen, not a bank). Large readable type, works on a phone and on a projector. Show Shona and Ndebele names next to English where it helps. British English in all UI copy. No em dashes in UI copy.

**Stack:** Vite + React + TypeScript + Tailwind + `@supabase/supabase-js`. Host on Cloudflare Pages (free plan). Deploy with `npx wrangler pages deploy`.

---
