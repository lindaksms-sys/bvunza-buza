# Bvunza Buza, Devpost submission (revised 5 December 2026)

Paste each block into the matching field on https://devpost.com/software/bvunza-buza/edit. The gallery images are in the `devpost/` folder next to this file, with captions at the end.

## Tagline (keep as is)

Your customers speak Shona and Ndebele. Now your business does too. Bvunza Buza takes WhatsApp orders and bookings 24/7 for Zim SMEs, built on CAIMEX.

## "Try it out" links (add all six)

- https://bvunza.creativehauz.space/chat/kwa-gogo (restaurant web chat, no sign-in)
- https://bvunza.creativehauz.space/chat/mai-tino-salon (salon web chat, no sign-in)
- https://wa.me/263713496289?text=GOGO (WhatsApp demo line, keyword GOGO for the restaurant)
- https://wa.me/263713496289?text=TINO (same line, keyword TINO for the salon)
- https://bvunza.creativehauz.space/poster/kwa-gogo (printable QR poster)
- https://bvunza.creativehauz.space (staff dashboard, sign-in)

## Story (Markdown)

## Who has the problem and how they handle it today

Walk into any small restaurant, salon or shop in Harare and you'll see the owner's phone buzzing with WhatsApp messages: "Muri kuvhura here?", "Imali bani?", "Can I book for 4 tonight?" or "Nomsa ari free riini?" Today the owner answers between cooking, braiding hair and serving, so most messages wait for hours. Orders are taken by voice note and scribbled on paper, prices get quoted from memory, tables get double booked and two customers turn up for the same stylist at the same time. Customers who'd rather write in Shona or Ndebele get slow replies or none at all. The sale walks next door.

Big companies have call centres. Small businesses have one tired phone. We wanted every Zimbabwean SME to have a front desk that never sleeps and speaks the customer's language.

## What it does

Bvunza Buza ("ask" in Shona and Ndebele) is an AI customer desk any small business can set up in minutes. Customers chat on WhatsApp or a web chat in Shona, Ndebele or English, by typing or by sending a voice note. Bvunza Buza:

- answers questions about the menu or services, prices, opening hours and delivery areas
- takes pickup and delivery orders, reads back the total and only places the order once the customer confirms
- books tables, checking capacity so the restaurant is never overbooked
- books salon appointments with a named stylist, offering only the times that stylist is actually free
- lets the customer change or cancel their own order in the same chat while the kitchen hasn't started it
- sends EcoCash merchant details and the exact amount to pay
- hands the chat to a human for complaints, allergies or anything it isn't sure about

Customers tap, they don't type. Whenever the question has a fixed set of answers (menu category, dish with its price, quantity, pickup or delivery, EcoCash or cash, stylist, free time slot, confirm) Bvunza Buza sends WhatsApp reply buttons or a list (chips in the web chat). Ordering sadza and nyama for pickup takes a handful of taps and one typed line. Booking cornrows with Nomsa on Tuesday takes about the same.

The business gets a live dashboard that fits what it does. A restaurant sees new orders pop up instantly on a kitchen board (New, Preparing, Ready), today's table bookings and a menu editor where marking a dish "sold out" changes the AI's answers immediately. A salon sees its appointments by day, each with the stylist, the service and how long the chair is taken, plus a services list with prices and durations. Both get a chat inbox where staff can take over any conversation and reply straight to the customer's WhatsApp, plus a safety log of every AI reply. A printable QR poster sends walk-in customers to the web chat or the WhatsApp line.

Our demo businesses are Kwa Gogo, a Harare restaurant serving sadza and nyama, road runner, matemba and mazoe, plus Mai Tino Hair Studio, a salon with three stylists and seven services. One WhatsApp number serves many businesses: customers start their message with the business's keyword (GOGO or TINO) and the number already serves several other demo businesses alongside them.

## How we built it

- **CAIMEX is the AI layer.** We use DeepSeek V4 Flash, hosted in Zimbabwe on CAIMEX, with tool calling for `place_order`, `book_table`, `find_slots`, `book_appointment` and `handoff_to_staff`, with `caimex/auto` as an automatic fallback when the main model is unavailable. The tools a business gets depend on what kind of business it is, so the restaurant can't book a stylist and the salon can't sell sadza.
- **Voice notes.** A WhatsApp voice note is downloaded by n8n, sent to our edge function and transcribed, CAIMEX's Zimbabwe-hosted speech model first and Whisper (through OpenRouter) as the fallback. The transcript is fed to the same model with a hint that it came from speech, so a mangled "two setsa and niyama" still becomes two sadza and beef stew. The reply comes back as text with tap buttons, which is the fastest round trip on a phone.
- **Prompt design.** The system prompt gives the model the live menu or service list with Shona and Ndebele names, the business's hours, stylists, delivery areas and payment details, plus a strict step-by-step flow for ordering and booking. It mirrors the customer's language, keeps replies short for WhatsApp and ends each fixed-choice question with a machine-readable list of choices. Our edge function strips that list out of the text and turns it into buttons, a list or chips, so the customer never sees the markup. Previous choices are fed back into the conversation history so the model keeps the pattern over a long chat.
- **Real availability.** Free times are computed in the edge function from the salon's opening hours, each service's duration and the stylist's existing appointments, in half-hour steps. A Postgres exclusion constraint on the bookings table makes a double booking impossible even if two customers confirm the same slot in the same second.
- **Supabase** (Postgres, Auth, Realtime and Edge Functions) stores businesses, menus, services, stylists, chats, orders and bookings. Row Level Security means each business's staff only ever see their own data. The CAIMEX and OpenRouter keys live in a private schema and are only read by the edge function, never by the browser.
- **n8n** connects our WhatsApp Business number (Meta Cloud API). It shows a typing indicator while CAIMEX thinks, routes messages by keyword to Bvunza Buza without disturbing the other businesses on the same number, downloads voice notes, builds the interactive WhatsApp messages and sends staff replies from the dashboard back to the customer.
- **React, TypeScript and Tailwind** for the dashboard, web chat and QR poster, hosted on Cloudflare Pages at bvunza.creativehauz.space.
- We used Claude (Anthropic) as a coding assistant for parts of the backend, database and frontend.

## Reliability and error handling

- Every order is validated server-side: prices, delivery fees and totals come from the database, not the model. The order number is issued by Postgres.
- Every appointment is checked server-side too: the time must be inside opening hours, on the half-hour grid and free for that stylist. If a slot is taken between the offer and the confirm, the customer is told and offered another, never silently double booked.
- If the main model fails, the request retries on `caimex/auto`. If that fails too, the customer gets a short apology in their language and the chat is handed to staff instead of hanging. If speech-to-text fails or hears nothing, the customer is asked to type or try again.
- Staff can hand a chat back to the AI at any time. The dashboard updates live over Supabase Realtime, so the kitchen never refreshes a page.
- The whole flow was tested end to end from a real phone: a WhatsApp order placed by tapping through category, dish, quantity, pickup and EcoCash landed on the kitchen board in under a minute. A salon appointment (Gel nails with Nomsa, Tuesday at 09:30) was booked by tapping through the same way after the bot refused a Sunday because the salon is closed.

## Safety and responsible AI

- Prices come from the database, never the model. The AI can't invent an item, a price or a stylist, or sell something that's sold out.
- Sensitive data is stripped before it reaches the AI: national ID numbers, card numbers and PINs are removed. The customer is told not to share them.
- No medical, legal or financial advice. Allergy and health questions go straight to a human.
- Prompt-injection resistant: the bot refuses requests to ignore its rules or reveal its instructions.
- Human in control: staff can take over any chat. If the AI fails, the chat is handed to staff automatically.
- Full audit trail: every reply is logged with the model used, response time, actions taken and any safety flags.
- Staff accounts need a confirmed email. Each account only sees the businesses it belongs to.
- Data stays local: the main model runs on CAIMEX infrastructure in Zimbabwe and doesn't train on customer chats.

## Challenges we ran into

- Getting natural replies in Shona and Ndebele, including mixed-language messages like "Ndingada sadza, how much?"
- Turning casual phrases like "kusasa ngo 7" (tomorrow at 7) into a correct booking time in Harare time.
- Teaching the model that "Any stylist" is a tap, not a person's name. A time typed as 10:15 should be nudged to the nearest free half hour rather than refused as taken.
- Routing one WhatsApp number to several businesses without breaking existing flows.
- Fitting tap options into WhatsApp's limits (3 buttons of 20 characters, or a list of 10 rows of 24). Long dish names fall back to their Shona or Ndebele name so nothing gets cut mid-word.
- Spoken replies: a voice note back added about 16 seconds to each turn, so for the demo the bot listens to voice and answers in text.
- Making sure the AI confirms before acting, so nobody gets an order or an appointment they didn't mean to make.

## Accomplishments that we're proud of

- A full order in Shona, from first message to an order on the kitchen board, in under a minute.
- A real WhatsApp order from a real phone, placed almost entirely by tapping buttons and lists.
- A real WhatsApp salon appointment from a real phone, with the bot only ever offering times Nomsa was actually free.
- A voice note saying "two sadza nenyama for pickup" coming back as a confirmed order with buttons in five seconds.
- A Ndebele table booking that understood "tomorrow at 7" correctly.
- The bot refusing to promise a peanut-safe meal, warning that the mufushwa contains dovi and calling a human.
- Staff replying from the dashboard and the customer seeing it on WhatsApp seconds later.

## What we learned

Local language is not a nice extra, it's the product. Customers relax and order more when the business answers in their language. We also learned that the safest AI is one with clear limits: let it do the routine work, keep the facts (prices, free slots) in the database and hand anything risky to a person. And on WhatsApp, a button beats a sentence: the fewer things a customer has to type, the more orders and bookings get finished.

## What's next for Bvunza Buza

- Spoken replies in Shona and Ndebele that arrive as fast as text, plus phone calls answered by the same assistant
- Live EcoCash payment links with automatic payment confirmation
- Templates for clinics, pharmacies and shops, so any SME can go live in minutes the way the restaurant and salon do today
- Offering Bvunza Buza as an add-on for Econet's SME customers, billed through EcoCash

## Built with (add these tags if missing)

caimex, claude, cloudflare-pages, deepseek, deno, n8n, openrouter, postgresql, react, supabase, tailwindcss, typescript, vite, whatsapp-cloud-api, whisper, ecocash

## Gallery images

All ten are uploaded to Devpost with these captions. The files live in the `devpost/` folder (PNG or JPG, under 5 MB each) and `01-thumbnail.png` is the project thumbnail.

1. `02-web-chat-kwa-gogo-menu.png`: web chat answering "Ndiratidzei menu" in Shona, with the menu categories as tappable chips.
2. `03-web-chat-kwa-gogo-dishes.png`: Kwa Gogo mains with prices, each one a chip so the customer taps instead of typing.
3. `04-web-chat-kwa-gogo-order.png`: a confirmed pickup order with the EcoCash merchant code and the exact amount to pay.
4. `05-web-chat-mai-tino-confirm.png`: Mai Tino Hair Studio reading back cornrows with Nomsa before it books anything.
5. `06-web-chat-mai-tino-booked.png`: the appointment card: stylist, how long the chair is taken and who it is for.
6. `07-qr-poster-kwa-gogo.png`: the printable QR poster that sends walk-in customers to the web chat or the WhatsApp line.
7. WhatsApp phone screenshot (not in the repo): the salon refuses a Sunday, lists Nomsa's free times as a tap list and books Gel nails with one tap on "Yes, book it".
8. WhatsApp phone screenshot (not in the repo): a Shona order, including a voice note, read back with delivery fee and total before it lands on the kitchen board as order 102.
9. `08-dashboard-kitchen-board.png`: the restaurant's kitchen board: orders arrive live and move from New to Preparing to Ready with one tap.
10. `09-dashboard-appointments.jpg`: Mai Tino's Appointments page: time, service, duration, stylist and whether the customer has arrived.
