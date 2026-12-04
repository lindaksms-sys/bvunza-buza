# Bvunza Buza staff dashboard

Vite + React + TypeScript + Tailwind, talking to the `bvunza-buza` Supabase project. Live at https://bvunza.creativehauz.space (Cloudflare Pages custom domain; https://bvunza-buza-dashboard.pages.dev still works)

## Run locally

```powershell
npm install
npm run dev
```

Copy `.env.example` to `.env` if it's missing. `VITE_N8N_SEND_URL` and `VITE_N8N_SEND_KEY` are optional until the n8n send webhook from Build 3 exists; without them staff replies are saved to the chat but not pushed to WhatsApp.

## Deploy

```powershell
npm run deploy
```

That builds and runs `wrangler pages deploy dist --project-name bvunza-buza-dashboard`. The Pages project was created as a classic Pages project (`--force`), so don't pass `--force` again.

The project was scaffolded from Cloudflare's Vite template, which is why a Worker deploy once slipped in: the `@cloudflare/vite-plugin` wrote `dist/wrangler.json` and `.wrangler/deploy/config.json` on every build and the deploy script ran plain `wrangler deploy`. Both are gone now. Don't add the plugin or a `wrangler.jsonc` back; if `.wrangler/deploy` or `dist/wrangler.json` ever reappear, delete them, deploy again and check that https://bvunza-buza-dashboard.pages.dev serves the new bundle.

## WhatsApp (Build 3)

Staff replies from the Inbox go out through the n8n workflow "Bvunza Buza · Send WhatsApp (staff replies)" at `https://n8n.creativehauz.space/webhook/bvunza-send` (POST `{ "to": "+263...", "text": "..." }`, header `x-bvunza-key`). The key lives in `.env` as `VITE_N8N_SEND_KEY`, never in the repo. A full export of the WhatsApp demo workflow taken before the Bvunza Buza branch was added is in `../n8n/backup-WA-Demo-Agent-2026-12-04.json`.

## Pages

- Orders: three-column board with realtime inserts, a chime and a highlight. `?kitchen=1` hides the header for the projector.
- Bookings: today and the next 7 days, seats used within 90 minutes against `table_capacity`.
- Inbox: handoffs pinned on top. Take over, hand back to AI, close and reply as staff.
- Menu: toggle availability live, add, edit and delete items.
- Safety log: audit rows from `ai_audit` with totals for today.
- Customer chat (public, no sign-in): `/chat/:slug`, for example https://bvunza-buza-dashboard.pages.dev/chat/kwa-gogo. Uses the `business_public` RPC and the `chat` and `widget-messages` edge functions.
- Changing a placed order: while an order is still New the customer can cancel it, or change the address, pickup or delivery, or payment method, in the same chat (`cancel_order` and `update_order` tools, limited to the customer's own orders in that conversation). The AI asks for confirmation first, the kitchen board shows "Cancelled by customer" or "Changed by customer" and a system line appears in the Inbox. Once the kitchen has started (Preparing or Ready) the AI says so and hands over to staff. Changing dishes means cancelling and ordering again.
- Tap options: when the assistant asks a question with fixed answers (menu category, dish, quantity, pickup or delivery, EcoCash or cash, confirm) it ends its reply with a `[[choices: A | B | C]]` line. The `chat` edge function strips it into an `options` field (up to 10, 24 characters each; a dish keeps its price as the description and falls back to its Shona or Ndebele name when the English one is too long). The widget shows them as chips, n8n sends WhatsApp reply buttons (3 or fewer) or a list. The function source is kept in `../supabase/functions/chat/index.ts`.
- QR poster (public, A4): `/poster/:slug`, for example https://bvunza-buza-dashboard.pages.dev/poster/kwa-gogo.

## First sign-in

Create an account on the sign-in page and open the confirmation link in the email (Supabase sends it; the link returns to the dashboard once the Site URL in Supabase Authentication is set to the pages.dev address). Then run this once in the Supabase SQL editor with the email you used:

```sql
insert into business_members (business_id, user_id, role)
select b.id, u.id, 'owner' from businesses b, auth.users u
where u.email = 'you@example.com'
on conflict do nothing;
```

The dashboard shows the same SQL, filled in with your email, until the link exists.
