# Bvunza Buza

**Your customers speak Shona and Ndebele. Now your business does too.**

Bvunza Buza ("ask" in Shona and Ndebele) is an AI customer desk for Zimbabwean SMEs. Customers chat on WhatsApp or a web chat in Shona, Ndebele or English, by typing or by sending a voice note. The assistant answers menu and service questions, takes pickup and delivery orders, books restaurant tables and salon appointments, sends EcoCash payment details and hands the chat to a human whenever it should. Staff watch it all on a live dashboard.

Built for the Econet E-Novate Hackathon 2026 (SME category) by team Bvunza Buza, OtherBrands Investments (Private) Limited trading as Kiscon Trading. The AI runs on DeepSeek V4 Flash hosted in Zimbabwe on CAIMEX.

## Try it

No sign-in needed for the customer side.

| What | Where |
|---|---|
| Restaurant web chat (Kwa Gogo) | https://bvunza.creativehauz.space/chat/kwa-gogo |
| Salon web chat (Mai Tino Hair Studio) | https://bvunza.creativehauz.space/chat/mai-tino-salon |
| WhatsApp, restaurant | https://wa.me/263713496289?text=GOGO |
| WhatsApp, salon | https://wa.me/263713496289?text=TINO |
| Printable QR poster | https://bvunza.creativehauz.space/poster/kwa-gogo |
| Staff dashboard (sign-in) | https://bvunza.creativehauz.space |

Try "Ndiratidzei menu", "Ngicela imenyu" or "Book a table for 4 tomorrow at 7". Most questions come back with tap buttons, so a whole order takes a handful of taps and one typed line. Replies take 5 to 15 seconds while the model thinks.

One WhatsApp number serves several businesses. Start a message with the business's keyword (GOGO or TINO) and the line remembers which business you're talking to.

### For the judges

The dashboard needs an account that belongs to a business. The sign-in details for a judging account are in the Devpost submission for the judging period and will be removed afterwards. That account is a member of both demo businesses, so you can switch between the restaurant's kitchen board and the salon's appointments page from the business picker.

## What's in the box

```
dashboard/   Vite + React + TypeScript + Tailwind app: staff dashboard, customer web chat (/chat/:slug) and QR poster (/poster/:slug)
supabase/    The chat edge function (the AI brain) and the later database migrations
n8n/         Export of the WhatsApp workflow and the tap-list picker code it uses
devpost/     Screenshots and the thumbnail used on Devpost
docs/        Design notes and implementation plans for the voice note and salon appointment features
```

The dashboard has its own [README](dashboard/README.md) with the page-by-page detail, the first sign-in steps and the deploy notes.

## How it works

```
Customer on WhatsApp  -> Meta Cloud API -> n8n workflow -+
                                                         +-> Supabase edge function "chat" -> CAIMEX (DeepSeek V4 Flash)
Customer on the web chat --------------------------------+              |
                                                                        v
                                        Postgres (businesses, menus, orders, bookings, chats, audit)
                                                                        |
                                        Supabase Realtime --------------+-> Staff dashboard on Cloudflare Pages
```

- **The edge function is the only place the AI is called.** It builds a system prompt from the live menu or service list (with Shona and Ndebele names), opening hours, stylists, delivery areas and payment details, then calls CAIMEX with tool calling for `place_order`, `book_table`, `find_slots`, `book_appointment`, `cancel_order`, `update_order` and `handoff_to_staff`. If the main model fails it retries on `caimex/auto`. If that fails too the customer gets a short apology in their language and the chat goes to staff.
- **Tap, don't type.** When a question has a fixed set of answers the model ends its reply with a choices line. The function strips it into an `options` field. n8n turns that into WhatsApp reply buttons or a list and the web chat shows chips.
- **Voice notes.** n8n downloads the audio and the function transcribes it (CAIMEX speech first, Whisper through OpenRouter as the fallback), then feeds the transcript to the same model with a hint that it came from speech.
- **Facts live in the database, not the model.** Prices, delivery fees and totals are computed server-side. Free salon slots are computed from opening hours, service durations and existing appointments. A Postgres exclusion constraint makes a double booking impossible.
- **Row Level Security** means a signed-in staff member only ever sees the businesses they belong to. The CAIMEX and OpenRouter keys live in a private schema and are only read by the edge function, never by the browser.
- **Safety.** National ID numbers, card numbers and PINs are stripped before the text reaches the model. Allergy, medical and legal questions go straight to a human. Every AI reply is logged to `ai_audit` with the model, latency, tools called and any guardrail flags. The dashboard's Safety page shows them.

The public API, if you want to call the assistant yourself:

```
POST https://atnxrmfcmpslqsebyjgh.supabase.co/functions/v1/chat
{ "channel": "web", "business": "kwa-gogo", "customer_ref": "any-session-id", "text": "Ndiratidzei menu" }
```

The reply holds `reply`, `options` (the tap choices), `handoff`, `order` and `booking`.

## Run it yourself

You'll need Node 20 or newer.

```powershell
cd dashboard
npm install
copy .env.example .env
npm run dev
```

The `.env.example` already points at the live Supabase project with its publishable key, which is safe in a browser. The optional `VITE_N8N_SEND_URL` and `VITE_N8N_SEND_KEY` let staff replies from the Inbox go out to WhatsApp. Without them replies are saved to the chat only.

To deploy the dashboard to Cloudflare Pages:

```powershell
npm run deploy
```

The edge function in `supabase/functions/chat` is deployed with the Supabase CLI (`supabase functions deploy chat`) and reads its keys from the database's private schema, so nothing secret is needed in the repo. The base schema was applied straight to the Supabase project during the hackathon. `supabase/migrations` holds the additions made after that: the voice replies bucket, the OpenRouter key function and salon appointments.

## Demo businesses

- **Kwa Gogo (Gogo's Kitchen)**, a Harare restaurant with 15 dishes: sadza and nyama, road runner, matemba, mazoe and more. Keyword `GOGO`.
- **Mai Tino Hair Studio**, a salon with three stylists and seven services. Keyword `TINO`.

## Built with

CAIMEX (DeepSeek V4 Flash), Supabase (Postgres, Auth, Realtime, Edge Functions on Deno), n8n with the WhatsApp Cloud API, React, TypeScript, Tailwind, Vite and Cloudflare Pages. Claude (Anthropic) helped write parts of the backend, database and frontend.
