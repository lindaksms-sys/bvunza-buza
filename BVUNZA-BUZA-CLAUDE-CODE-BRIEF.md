# Bvunza Buza: Claude Code build brief

Paste the **Shared context** section into Claude Code first (or save this whole file as `CLAUDE.md` in an empty project folder). Then run the three build prompts **in order**: Build 1, Build 2, Build 3.

Deadline: Devpost submission closes **Tuesday 8 December 2026, 2pm Harare time**. The expo is 8 and 9 December at HICC.

---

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
| `messages` | id (bigserial), conversation_id, business_id, role `customer` / `ai` / `staff` / `system`, body, created_at |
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
{ "routed": true, "business": "kwa-gogo", "reply": "text to send, or null when staff have taken over", "handoff": false, "order": {...} | null, "booking": {...} | null }
```
`404 { "routed": false }` means no business matched. Replies can take 5 to 15 seconds (model: DeepSeek V4 Flash, hosted in Zimbabwe on CAIMEX, fallback `caimex/auto`).

The endpoint already handles: redacting ID, card and PIN numbers; server-side prices; sold-out checks; table capacity; handover to staff; audit logging; and replying in the customer's language.

**Design direction for all screens:** warm, local and modern. Terracotta or clay accent, cream background, deep green secondary (think a Harare kitchen, not a bank). Large readable type, works on a phone and on a projector. Show Shona and Ndebele names next to English where it helps. British English in all UI copy. No em dashes in UI copy.

**Stack:** Vite + React + TypeScript + Tailwind + `@supabase/supabase-js`. Host on Cloudflare Pages (free plan). Deploy with `npx wrangler pages deploy`.

---

## Build 1: Restaurant dashboard

> Build the Bvunza Buza staff dashboard as a Vite + React + TypeScript + Tailwind app using the Supabase project in the shared context. Use Supabase Auth (email and password). After sign-in, load the businesses the user belongs to through `business_members` and let them switch business if they have more than one. Default to Kwa Gogo.
>
> Pages:
> 1. **Orders (home, big-screen friendly):** a three-column board (New, Preparing, Ready) with completed and cancelled orders hidden behind a filter. Each card shows order number, customer name, pickup or delivery (plus address), items with quantities, total in USD, payment method and a Paid or Unpaid badge. Buttons move the order to the next status, mark it paid and cancel it (with a confirm step). Subscribe to Supabase Realtime on `orders` so new orders appear instantly with a short chime and a highlight animation. Add a full-screen "Kitchen view" toggle for the projector.
> 2. **Bookings:** today and the next 7 days grouped by day, with time, name, party size, notes and status buttons (Seated, No show, Cancel). Show seats used against `table_capacity` per time slot. Realtime on `bookings`.
> 3. **Inbox:** conversation list (channel icon, customer, last message time, status badge; handoffs pinned on top in red with the reason). Opening one shows the full thread with customer, AI, staff and system bubbles clearly styled. Buttons: "Take over" (sets status to `human`), "Hand back to AI" (sets `ai`) and "Close". A reply box inserts a `staff` message. For WhatsApp conversations, also POST the reply to the n8n send webhook from Build 3 (read its URL from the env var `VITE_N8N_SEND_URL`; skip quietly if unset). Realtime on `messages` and `conversations`.
> 4. **Menu:** items grouped by category with English, Shona and Ndebele names, price, tags and an Available toggle (sold out should update instantly, because the AI reads this live). Add, edit and delete items with validation (price 0 or more, name required).
> 5. **Safety log:** a simple table from `ai_audit` (time, model, response time, actions taken, guardrail flags, ok or error) plus totals: chats today, average response time, handoffs and redactions. This page is for the judges' "Safety and Responsible Behaviour" score.
>
> Also: a header with the business name and a live "AI on" status dot; loading, empty and error states everywhere; and a Sign out button. Prices always show as `$0.00`. Times show in Africa/Harare.
>
> One-off setup: after I create my login on the sign-in page, give me the SQL to run in the Supabase SQL editor that links my user to both demo businesses as `owner`:
> ```sql
> insert into business_members (business_id, user_id, role)
> select b.id, u.id, 'owner' from businesses b, auth.users u where u.email = 'linda@creativehauz.space'
> on conflict do nothing;
> ```
> When done, deploy to Cloudflare Pages as `bvunza-buza-dashboard` and give me the URL.

---

## Build 2: Customer web chat widget

> Build the Bvunza Buza customer chat as a separate small Vite + React + TypeScript + Tailwind app (or a route in the same repo, served at `/chat/:slug`). It must work well on a phone, because judges will scan a QR code.
>
> - Load the business by slug using the publishable key (add a public read-only view or RPC for the safe fields only: name, kind, about, address, opening_hours. Do NOT open the `businesses` table to anon).
> - Header: business name, "Chat in Shona, Ndebele or English", and a small "Powered by Bvunza Buza on CAIMEX" note.
> - Quick-start chips: "Ndiratidzei menu" (Shona), "Ngicela imenyu" (Ndebele), "Show me the menu", "Book a table", "Talk to a person".
> - Create a random `customer_ref` per browser (prefix `web-`), keep it in localStorage (wrap in try/catch), and POST each message to the `chat` endpoint with `channel: "web"` and the slug.
> - Show a typing indicator while waiting (replies take up to 15 seconds), keep message history on screen, and render line breaks. When the response includes `order`, show a receipt card (order number, items, total, EcoCash merchant code and amount, with a copy button). When it includes `booking`, show a booking card.
> - When `handoff` is true, show "A staff member will reply here shortly" and poll for staff replies every 5 seconds. For this, create a new edge function `widget-messages` (verify_jwt false) that takes `slug`, `customer_ref` and `after_id`, and returns only that conversation's `staff` and `ai` messages after `after_id`, using the service role inside the function. Rate-limit it simply (for example, ignore `customer_ref` values that don't start with `web-`).
> - A small privacy line under the input: "Please don't share ID numbers, card numbers or PINs."
> - Also build a one-page **QR poster** at `/poster/:slug` (A4, printable) with the business name, a big QR code to `/chat/:slug`, "Scan to order or book in Shona, Ndebele or English" and the WhatsApp option: "WhatsApp +263 71 349 6289 and start your message with GOGO".
>
> Deploy with the dashboard on Cloudflare Pages and give me the live chat URL for Kwa Gogo.

---

## Build 3: n8n WhatsApp routing (use the n8n MCP)

> Use the n8n MCP to open my existing WhatsApp workflow for +263 71 349 6289 (Meta Cloud API), which already serves 4 other demo businesses. **Do not change how those 4 businesses work.** First export a backup copy of the workflow and show me its structure before editing.
>
> Add a Bvunza Buza branch:
> 1. Right after the WhatsApp trigger, add a check: if the message text starts with `GOGO` or `TINO` (case-insensitive), OR the sender has an open Bvunza Buza conversation, send it down the new branch. Everything else follows the existing path unchanged. To check for an open conversation, it's simplest to always try the Bvunza Buza endpoint first only when the keyword matches, and otherwise store the sender's number in n8n static data (or a small n8n Data Table) with a 24-hour expiry when they started with GOGO or TINO.
> 2. New branch: HTTP Request node, POST `https://atnxrmfcmpslqsebyjgh.supabase.co/functions/v1/chat`, JSON body `{ "channel": "whatsapp", "customer_ref": <sender phone>, "customer_name": <WhatsApp profile name>, "text": <message text> }`, timeout 60 seconds.
> 3. If the response has a non-null `reply`, send it back with the same Meta send-message node and credentials the workflow already uses. If `reply` is null (staff have taken over), send nothing.
> 4. If the HTTP call fails, send: "Ndine urombo, edzai zvakare munguva pfupi. / Sorry, please try again in a moment."
> 5. Mark the incoming message as read and, if the workflow supports it, show a typing indicator while waiting.
> 6. Add a second small workflow with a Webhook trigger (POST, header auth with a secret I choose) that takes `{ "to": "+263...", "text": "..." }` and sends a WhatsApp message with the same credentials. This is what the dashboard calls when staff reply. Give me its production URL and secret so I can set `VITE_N8N_SEND_URL`.
>
> Test by sending "GOGO Mhoro, ndingawana menu here?" from my phone, and confirm a message without a keyword still goes to the old flow.

---

## Before the expo (do on Monday 7 December)

Clear test data in the Supabase SQL editor:
```sql
delete from orders; delete from bookings; delete from messages; delete from conversations; delete from ai_audit;
```

Demo checklist
- [ ] Dashboard open in Kitchen view on the laptop connected to the projector
- [ ] QR poster printed for the judges' table
- [ ] Live script: a judge orders in Shona on WhatsApp ("GOGO ...") and the order pops up on the board, then a Ndebele table booking, then the peanut allergy question to show the handover and the safety log
- [ ] Mark one dish sold out live and ask the bot for it
- [ ] Backup: a screen recording of the full flow in case the venue Wi-Fi fails
- [ ] Devpost submission: who has the problem (small Zim restaurants and shops losing customers who'd rather not type in English), how they handle it now (manual WhatsApp replies and missed messages), what Bvunza Buza does, CAIMEX use (DeepSeek V4 Flash hosted in Zimbabwe, tools for orders and bookings, Qwen for future voice notes), safety measures and the team

After the hackathon: create a new CAIMEX key and delete the old one, because the old one was shared in chat.
