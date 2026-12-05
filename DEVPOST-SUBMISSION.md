# Bvunza Buza, Devpost submission (revised 4 December 2026)

Paste each block into the matching field on https://devpost.com/software/bvunza-buza/edit

## Tagline (keep as is)

Your customers speak Shona and Ndebele. Now your business does too. Bvunza Buza takes WhatsApp orders and bookings 24/7 for Zim SMEs, built on CAIMEX.

## "Try it out" links (add all four)

- https://bvunza.creativehauz.space/chat/kwa-gogo (customer web chat, no sign-in)
- https://wa.me/263713496289?text=GOGO (WhatsApp demo line, keyword GOGO)
- https://bvunza.creativehauz.space/poster/kwa-gogo (printable QR poster)
- https://bvunza.creativehauz.space (staff dashboard, sign-in)

## Story (Markdown)

## Who has the problem and how they handle it today

Walk into any small restaurant, salon or shop in Harare and you'll see the owner's phone buzzing with WhatsApp messages: "Muri kuvhura here?", "Imali bani?", "Can I book for 4 tonight?" Today the owner answers between cooking, cutting hair and serving, so most messages wait for hours. Orders are taken by voice note and scribbled on paper, prices get quoted from memory and tables get double booked. Customers who'd rather write in Shona or Ndebele get slow replies, or none, and the sale walks next door.

Big companies have call centres. Small businesses have one tired phone. We wanted every Zimbabwean SME to have a front desk that never sleeps and speaks the customer's language.

## What it does

Bvunza Buza ("ask" in Shona and Ndebele) is an AI customer desk any small business can set up in minutes. Customers chat on WhatsApp or a web chat in Shona, Ndebele or English, and Bvunza Buza:

- answers questions about the menu, prices, opening hours and delivery areas
- takes pickup and delivery orders, reads back the total and only places the order once the customer confirms
- books tables, checking capacity so the restaurant is never overbooked
- sends EcoCash merchant details and the exact amount to pay
- hands the chat to a human for complaints, allergies or anything it isn't sure about

Customers tap, they don't type. Whenever the question has a fixed set of answers (menu category, dish with its price, quantity, pickup or delivery, EcoCash or cash, confirm the order) Bvunza Buza sends WhatsApp reply buttons or a list, and chips in the web chat. Ordering sadza and nyama for pickup takes a handful of taps and one typed line.

The business gets a live dashboard: new orders pop up instantly on a kitchen board (New, Preparing, Ready), today's bookings, a chat inbox where staff can take over any conversation and reply straight to the customer's WhatsApp, a menu editor where marking a dish "sold out" changes the AI's answers immediately, and a safety log of every AI reply. A printable QR poster sends walk-in customers to the web chat or the WhatsApp line.

Our demo business is Kwa Gogo, a Harare restaurant serving sadza and nyama, road runner, matemba and mazoe. One WhatsApp number serves many businesses: customers start their message with the business's keyword (for example GOGO) and the number already serves several other demo businesses alongside Kwa Gogo.

## How we built it

- **CAIMEX is the AI layer.** We use DeepSeek V4 Flash, hosted in Zimbabwe on CAIMEX, with tool calling for `place_order`, `book_table` and `handoff_to_staff`, and `caimex/auto` as an automatic fallback when the main model is unavailable.
- **Prompt design.** The system prompt gives the model the live menu with Shona and Ndebele names, the business's hours, delivery areas and payment details, and a strict step-by-step ordering flow. It mirrors the customer's language, keeps replies short for WhatsApp and ends each fixed-choice question with a machine-readable list of choices. Our edge function strips that list out of the text and turns it into buttons, a list or chips, so the customer never sees the markup. Previous choices are fed back into the conversation history so the model keeps the pattern over a long chat.
- **Supabase** (Postgres, Auth, Realtime and Edge Functions) stores businesses, menus, chats, orders and bookings. Row Level Security means each business's staff only ever see their own data. The CAIMEX key lives in a private schema and is only read by the edge function, never by the browser.
- **n8n** connects our WhatsApp Business number (Meta Cloud API). It shows a typing indicator while CAIMEX thinks, routes messages by keyword to Bvunza Buza without disturbing the other businesses on the same number, builds the interactive WhatsApp messages and sends staff replies from the dashboard back to the customer.
- **React, TypeScript and Tailwind** for the dashboard, web chat and QR poster, hosted on Cloudflare Pages at bvunza.creativehauz.space.
- We used Claude (Anthropic) as a coding assistant for parts of the backend, database and frontend.

## Reliability and error handling

- Every order is validated server-side: prices, delivery fees and totals come from the database, not the model, and the order number is issued by Postgres.
- If the main model fails, the request retries on `caimex/auto`. If that fails too, the customer gets a short apology in their language and the chat is handed to staff instead of hanging.
- Staff can hand a chat back to the AI at any time, and the dashboard updates live over Supabase Realtime, so the kitchen never refreshes a page.
- The whole flow was tested end to end from a real phone: a WhatsApp order placed by tapping through category, dish, quantity, pickup and EcoCash, landing on the kitchen board as order 102 in under a minute.

## Safety and responsible AI

- Prices come from the database, never the model. The AI can't invent an item or a price, or sell something that's sold out.
- Sensitive data is stripped before it reaches the AI: national ID numbers, card numbers and PINs are removed, and the customer is told not to share them.
- No medical, legal or financial advice. Allergy and health questions go straight to a human.
- Prompt-injection resistant: the bot refuses requests to ignore its rules or reveal its instructions.
- Human in control: staff can take over any chat, and if the AI fails, the chat is handed to staff automatically.
- Full audit trail: every reply is logged with the model used, response time, actions taken and any safety flags.
- Staff accounts need a confirmed email, and each account only sees the businesses it belongs to.
- Data stays local: the main model runs on CAIMEX infrastructure in Zimbabwe and doesn't train on customer chats.

## Challenges we ran into

- Getting natural replies in Shona and Ndebele, including mixed-language messages like "Ndingada sadza, how much?"
- Turning casual phrases like "kusasa ngo 7" (tomorrow at 7) into a correct booking time in Harare time.
- Routing one WhatsApp number to several businesses without breaking existing flows.
- Fitting tap options into WhatsApp's limits (3 buttons of 20 characters, or a list of 10 rows of 24). Long dish names fall back to their Shona or Ndebele name so nothing gets cut mid-word.
- Making sure the AI confirms before acting, so nobody gets an order they didn't mean to place.

## Accomplishments that we're proud of

- A full order in Shona, from first message to an order on the kitchen board, in under a minute.
- A real WhatsApp order from a real phone, placed almost entirely by tapping buttons and lists.
- A Ndebele table booking that understood "tomorrow at 7" correctly.
- The bot refusing to promise a peanut-safe meal, warning that the mufushwa contains dovi and calling a human.
- Staff replying from the dashboard and the customer seeing it on WhatsApp seconds later.

## What we learned

Local language is not a nice extra, it's the product. Customers relax and order more when the business answers in their language. We also learned that the safest AI is one with clear limits: let it do the routine work and hand anything risky to a person. And on WhatsApp, a button beats a sentence: the fewer things a customer has to type, the more orders get finished.

## What's next for Bvunza Buza

- Voice notes in Shona and Ndebele using CAIMEX speech models, for customers who'd rather talk than type
- Live EcoCash payment links with automatic payment confirmation
- Templates for salons, clinics, pharmacies and shops, so any SME can go live in minutes
- Offering Bvunza Buza as an add-on for Econet's SME customers, billed through EcoCash

## Built with (add these tags if missing)

caimex, claude, cloudflare-pages, deepseek, deno, n8n, postgresql, react, supabase, tailwindcss, typescript, vite, whatsapp-cloud-api, ecocash

## Suggested gallery images (the post has none yet)

1. Phone screenshot of the WhatsApp chat showing the dish list and the Pickup / Delivery buttons
2. Web chat at /chat/kwa-gogo with the chips visible
3. Dashboard kitchen board with order 102 on it
4. The QR poster at /poster/kwa-gogo
