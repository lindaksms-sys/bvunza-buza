# Salon appointments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A customer books a salon appointment (service, stylist, day, time) through the chat, the assistant only offers times the stylist is free for and the appointment shows on Mai Tino's dashboard at once.

**Architecture:** Services are `menu_items` with a duration; stylists are a new `staff` table; appointments are `bookings` rows with a stylist, service and end time, guarded by a Postgres exclusion constraint. The chat function gets a salon prompt and two salon tools (`find_slots`, `book_appointment`) chosen by `businesses.kind`. The dashboard's Bookings and Menu pages learn the salon shape and the widget shows an appointment card.

**Tech Stack:** Supabase Postgres (`btree_gist`), Supabase Edge Functions (Deno), Vite + React + TypeScript + Tailwind, Cloudflare Pages.

**Spec:** `docs/superpowers/specs/2026-12-05-salon-appointments-design.md`

## Global Constraints

- British English, no em dashes, no comma before "and", contractions, in UI copy, comments, docs and commit messages.
- Harare time (UTC+2, no DST) everywhere; slot grid 30 minutes; a slot must start at least 30 minutes from now.
- Tap options: at most 10 items of at most 24 characters each; `find_slots` returns at most 9 so "Later times" fits.
- The chat function keeps `verify_jwt: false`, the service role and the existing voice path. The file has CRLF line endings: edit with the Python split-and-join pattern used before, never with a tool that rewrites line endings.
- Cloudflare Pages deploy: `npm run deploy` in `dashboard/`, never `--force`, no `_redirects`.
- Claude opens every PR; the user merges. Commits end with `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`.
- Live project `atnxrmfcmpslqsebyjgh` is shared with Kwa Gogo: migrations only add; nothing existing is dropped or renamed.

## Review Focus

- A time in the past or on a closed day: `find_slots` returns no slots with a note, `book_appointment` refuses. Tested in Task 2.
- A stale slot (offered, then taken by another customer): `book_appointment` refuses with "That time has just been taken" and, if the check is skipped by a race, the database refuses with `23P01`. Tested in Task 1 (constraint) and Task 2 (tool).
- "Any stylist" across turns: `book_appointment` with no `staff_id` and no `staff_name` picks the first free stylist, never a busy one. Tested in Task 2.
- A service that doesn't fit before closing (box braids at 15:00 when the salon closes at 18:00): not offered. Tested in Task 2.
- Kwa Gogo unchanged: a text order and a table booking still work and the restaurant dashboard still shows Orders first. Tested in Tasks 2 and 3.

---

### Task 1: Schema and seed

**Files:**
- Create: `supabase/migrations/20261206090000_salon_appointments.sql`

**Interfaces:**
- Produces: table `public.staff(id, business_id, name, active, sort, created_at)`; columns `menu_items.duration_min int`, `businesses.hours jsonb`, `bookings.staff_id uuid`, `bookings.menu_item_id uuid`, `bookings.service_name text`, `bookings.ends_at timestamptz`; constraint `bookings_staff_no_overlap`.

- [ ] **Step 1: Write the migration** with, in order: `create extension if not exists btree_gist;` the `staff` table (`id uuid primary key default gen_random_uuid()`, `business_id uuid not null references public.businesses(id) on delete cascade`, `name text not null`, `active boolean not null default true`, `sort int not null default 0`, `created_at timestamptz not null default now()`), `alter table public.staff enable row level security;` and `create policy "members all staff" on public.staff for all using (public.is_member(business_id)) with check (public.is_member(business_id));` then the four `alter table ... add column if not exists` lines for `menu_items.duration_min int`, `businesses.hours jsonb`, `bookings.staff_id uuid references public.staff(id) on delete set null`, `bookings.menu_item_id uuid references public.menu_items(id) on delete set null`, `bookings.service_name text`, `bookings.ends_at timestamptz`; then

  ```sql
  alter table public.bookings add constraint bookings_staff_no_overlap
    exclude using gist (staff_id with =, tstzrange(booking_at, ends_at) with &&)
    where (staff_id is not null and status in ('confirmed', 'seated'));
  ```

  then the seed in a `do $$ declare v_id uuid; begin select id into v_id from public.businesses where slug = 'mai-tino-salon'; if v_id is null then return; end if; ... end $$;` block: `update businesses set hours = '{"2":["08:00","18:00"],"3":["08:00","18:00"],"4":["08:00","18:00"],"5":["08:00","18:00"],"6":["08:00","18:00"]}' where id = v_id and hours is null;` three `insert into staff (business_id, name, sort) select v_id, 'Mai Tino', 1 where not exists (select 1 from staff where business_id = v_id and name = 'Mai Tino');` (then Rudo 2, Nomsa 3) and seven `insert into menu_items (business_id, category, name, name_sn, name_nd, price_usd, duration_min, available, sort) select ... where not exists (select 1 from menu_items where business_id = v_id and name = ...)` rows exactly as the spec lists them (Box braids 35/240, Knotless braids 45/300, Cornrows 12/90, Wash and set 10/60, Relaxer and treatment 15/90, Kids' cornrows 8/60, Gel nails 15/60; sort 1 to 7; Shona and Ndebele names from the spec). Top comment: what the migration adds and that the seed is for the demo salon only.

- [ ] **Step 2: Apply it** with MCP `apply_migration` (project `atnxrmfcmpslqsebyjgh`, name `salon_appointments`).

- [ ] **Step 3: Verify the schema and seed**

  Run (MCP `execute_sql`):
  ```sql
  select (select count(*) from staff s join businesses b on b.id = s.business_id where b.slug = 'mai-tino-salon') as stylists,
         (select count(*) from menu_items m join businesses b on b.id = m.business_id where b.slug = 'mai-tino-salon' and m.duration_min > 0) as services,
         (select hours->'2'->>0 from businesses where slug = 'mai-tino-salon') as tue_open,
         (select count(*) from menu_items m join businesses b on b.id = m.business_id where b.slug = 'kwa-gogo') as gogo_items;
  ```
  Expected: `3, 7, 08:00, 15`.

- [ ] **Step 4: Verify the constraint refuses an overlap**

  Run, inside one `do` block that inserts two bookings for Rudo (`booking_at` tomorrow 10:00+02, `ends_at` 14:00+02, then 11:00 to 12:00) and catches `exclusion_violation`, raising notice `blocked` in the handler, then deletes both: expected notice `blocked` and `select count(*) from bookings where customer_name = 'constraint test'` returns 0. Also confirm a table booking with `staff_id` null is unaffected: insert two Kwa Gogo rows at the same time with `staff_id` null, expect success, then delete them.

- [ ] **Step 5: Reapply is a no-op**: run the seed block again via `execute_sql`; the counts in Step 3 are unchanged.

- [ ] **Step 6: Commit** `supabase/migrations/20261206090000_salon_appointments.sql` with message "Add stylists, service durations and the appointment columns".

### Task 2: Chat function: salon prompt and tools

**Files:**
- Modify: `supabase/functions/chat/index.ts` (constants near line 5; `tools` at line 248; `systemPrompt` at line 268; `callModel` at line 331; `runTool` at line 345; the handler's menu load near line 503 and `ctx` near line 519)

**Interfaces:**
- Consumes: Task 1 columns.
- Produces: tools `find_slots({ menu_item_id, date, staff_id?, after? })` → `{ ok, date, service, duration_min, slots: [{ time, staff_id, staff_name }], more, note? }` and `book_appointment({ menu_item_id, date, time, customer_name, staff_id?, staff_name?, notes? })` → `{ ok, booking_id, when_harare, ends_harare, service, staff_name, price_usd }`; response `booking` carries `service_name`, `staff_id`, `ends_at` and `staff_name`.

- [ ] **Step 1: Write the edit script** `C:\Users\linda\AppData\Local\Temp\claude\s\801964157360\scratchpad\salon\edit-chat.py` on the pattern of the earlier `voice/add-openrouter.py` (read bytes, assert CRLF, split to LF, `rep(old, new)` with an exact-count assert, write back as CRLF). It makes these replacements:

  1. After `const MAX_AUDIO_BYTES` add `const SLOT_MIN = 30;` and a comment that a salon stylist takes one client at a time.
  2. Split `tools`: pull the `handoff_to_staff` entry into `const handoffTool = {...}`, keep `const tools = [place_order, book_table, cancel_order, update_order, handoffTool]` and add `const salonTools = [findSlotsTool, bookAppointmentTool, handoffTool]` with the two schemas (`find_slots`: required `menu_item_id`, `date`; `book_appointment`: required `menu_item_id`, `date`, `time`, `customer_name`; descriptions say "Only call after the customer confirmed the service, stylist, day, time and name" for booking and "Free start times for a service on one day. Call before offering any time." for slots).
  3. `callModel(messages)` becomes `callModel(messages, toolset)` and sends `tools: toolset`. The loop in the handler passes `ctx.isSalon ? salonTools : tools`.
  4. Add helpers above `runTool`:
     - `isoWeekday(date: string): number` (1 Monday to 7 Sunday, from `new Date(\`${date}T12:00:00+02:00\`).getUTCDay()`).
     - `dayHours(b, date): [string, string] | null` from `b.hours?.[String(isoWeekday(date))]`.
     - `hmToMs(date, hm): number` (`+02:00`, validates `HH:MM`).
     - `async function freeStarts(b, service, staff: any[], date: string, afterMs: number): Promise<Array<{ ms: number; staff: any }>>`: loads confirmed and seated bookings with `staff_id in staff ids` whose `ends_at > dayOpen` and `booking_at < dayClose`, then for every grid start from open to close (step `SLOT_MIN`) where `start >= max(afterMs, now + SLOT_MIN min)` and `start + duration <= close`, returns the first stylist (in the given order) with no overlap (`start < b.ends_at && start + duration > b.booking_at`). One entry per start.
  5. In `runTool`, before the `return { ok: false, error: "unknown tool" }`, add `find_slots` and `book_appointment`:
     - Both: `const service = menu.find((x) => x.id === args.menu_item_id)`; unknown or unavailable or no `duration_min` → `{ ok: false, error: "Unknown or unavailable service" }`. Date must match `^\d{4}-\d{2}-\d{2}$`; a closed day (`dayHours` null) → `{ ok: false, error: "Closed that day, offer another day" }`. Stylists: `ctx.staff` (active, ordered by sort; loaded in Step 2 below).
     - `find_slots`: stylists = the one with `args.staff_id` if given (unknown id → error "Unknown stylist"), else all. `afterMs` from `args.after` if valid else 0. `const starts = await freeStarts(...)`; return `slots` = first 9 mapped to `{ time: HH:MM Harare, staff_id, staff_name }`, `more: starts.length > 9`, and `note: "No free times that day, offer another day"` when empty.
     - `book_appointment`: validate time; `at = hmToMs(date, time)`; past → "That time is in the past"; outside hours or `at + duration > close` → "Outside opening hours, offer a time that fits". Resolve the stylist: by `staff_id`, else by `staff_name` (case-insensitive, trimmed) → unknown name → "Unknown stylist, offer the list", else the first entry of `freeStarts(b, service, allStaff, date, at)` whose `ms === at` → none → "That time has just been taken, offer another". With a named stylist, run `freeStarts` for that stylist alone and require an entry with `ms === at`, same error. Insert `{ business_id, conversation_id, customer_name (80 chars), customer_ref, party_size: 1, booking_at, ends_at, staff_id, menu_item_id, service_name: service.name, notes }`; on `error.code === "23P01"` return the "just been taken" error; on other errors return the message. Set `ctx.booking = { ...data, staff_name }` and return the Produces shape with `price_usd: Number(service.price_usd)`.
  6. In the handler, after the `Promise.all` that loads `menu`, `hist` and `openOrders`, for a salon load `const { data: staff } = isSalon ? await db.from("staff").select("id,name").eq("business_id", b.id).eq("active", true).order("sort") : { data: [] }` (fold it into the `Promise.all` so the restaurant path adds no query: a resolved `{ data: [] }` when not a salon). Put `isSalon` and `staff` on `ctx`.
  7. `systemPrompt(b, menu, openOrders)` becomes `systemPrompt(b, menu, openOrders, staff)` and returns `salonPrompt(b, menu, staff)` when `b.kind === "salon"`. `salonPrompt` reuses the opening lines (identity, date, LANGUAGE, 🎤 line), BUSINESS INFO without the Delivery, Payment and Tables lines, then the SERVICES block (menu lines plus `| ${m.duration_min} min`), the STYLISTS line with ids, HOW TO BOOK AN APPOINTMENT (the seven steps from the spec, word for word), the TAP OPTIONS block with the salon list (categories, services up to 10, stylists plus Any stylist, Today | Tomorrow | Another day, the times returned plus Later times when `more`, Yes, book it | Change something), and the SAFETY RULES with the last line "Stay on topic: this business, its services and appointments." The restaurant prompt text is byte-for-byte unchanged.
  8. `fallbackOptions`: add, before the order confirmation rule, `if (/book (it|this|that|the appointment)|appointment.{0,40}(confirm|right|correct)|ndibhuke|ngibhukhe/.test(t)) return mk(["Yes, book it", "Change something"]);` so a forgotten choices line still gets buttons.

- [ ] **Step 2: Run the script** with `python -I <script> "supabase/functions/chat/index.ts"` and `git diff --stat` shows only that file.

- [ ] **Step 3: Deploy** with MCP `deploy_edge_function` (`chat`, `verify_jwt: false`, the whole file as today). Expect a new version (v10).

- [ ] **Step 4: Verify slots and a booking through the live function**

  Write the requests to the scratchpad and send them with `curl -s -X POST https://atnxrmfcmpslqsebyjgh.supabase.co/functions/v1/chat -H "Content-Type: application/json" --data-binary @file.json`. Use `customer_ref: "salon-test-1"`, `channel: "web"`, `business: "mai-tino-salon"`. Send in turn: `"Ndinoda box braids"`, then the stylist choice `"Rudo"`, then `"Tomorrow"` (pick a day the salon is open; if tomorrow is Sunday or Monday write the date instead), then the first time offered, then `"Linda"`, then `"Yes, book it"`. Expected: the reply after "Tomorrow" has `options` whose titles are `HH:MM` times from 08:00 and the last reply has `booking` with `service_name: "Box braids"`, `staff_name: "Rudo"` and `ends_at` four hours after `booking_at`. Confirm in SQL: one `bookings` row for `customer_ref = 'salon-test-1'` with `staff_id` = Rudo's id and `party_size = 1`; `ai_audit.tools_called` for the chat includes `find_slots` and `book_appointment`.

- [ ] **Step 5: Verify the clash and "Any stylist"**

  With `customer_ref: "salon-test-2"`: ask for cornrows, `"Rudo"`, the same day, and expect the times offered to skip the four hours of the first booking (no `HH:MM` between the first booking's start and end). Then with `customer_ref: "salon-test-3"`: box braids, `"Any stylist"`, same day, the time of the first booking; expect the reply to name a stylist other than Rudo and the booking row's `staff_id` to be Mai Tino's. Then force the stale case by SQL: insert a confirmed booking for Nomsa at tomorrow 09:00 to 10:00 and send, as `salon-test-4`, a wash and set with Nomsa at 09:00; expect the assistant not to offer 09:00 and, if it tries, a reply that offers another time (audit `ok` stays true).

- [ ] **Step 6: Verify a closed day and a service that doesn't fit**

  `salon-test-5`: knotless braids (5 h) on an open day at `"15:00"` typed by hand; expect no booking and a reply offering earlier times. `salon-test-6`: any service on the next Sunday; expect "closed" and an offer of another day. `select count(*) from bookings where customer_ref in ('salon-test-5','salon-test-6')` is 0.

- [ ] **Step 7: Verify Kwa Gogo is unchanged**: `customer_ref: "gogo-test-1"`, `business: "kwa-gogo"`, `"Hello"` → a reply with category options and `booking: null`; then `"Book a table for 2 tomorrow at 7pm, name Linda"` → eventually a `booking` with `party_size: 2` and `staff_id: null`. Then clean up: `delete from bookings where customer_ref like 'salon-test-%' or customer_ref like 'gogo-test-%'; delete from messages where conversation_id in (select id from conversations where customer_ref like 'salon-test-%' or customer_ref like 'gogo-test-%'); delete from ai_audit where conversation_id in (...same...); delete from conversations where customer_ref like 'salon-test-%' or customer_ref like 'gogo-test-%';` and the Nomsa row from Step 5.

- [ ] **Step 8: Commit** `supabase/functions/chat/index.ts` with "Teach the chat function to book salon appointments".

### Task 3: Dashboard types, navigation and home route

**Files:**
- Modify: `dashboard/src/lib/types.ts`, `dashboard/src/lib/format.ts`, `dashboard/src/components/Shell.tsx:10-16`, `dashboard/src/app/App.tsx:22-32`

**Interfaces:**
- Produces: `Business.hours: Record<string, [string, string]> | null`; `MenuItem.duration_min: number | null`; `Booking` adds `staff_id: string | null`, `menu_item_id: string | null`, `service_name: string | null`, `ends_at: string | null`; `export type Staff = { id: string; business_id: string; name: string; active: boolean; sort: number; created_at: string }`; `export function fmtDuration(min: number): string` ("45 min", "1 h", "1 h 30", "4 h"); `export const isSalon = (b: Business | null | undefined) => b?.kind === 'salon'` in `types.ts`.

- [ ] **Step 1: Types and `fmtDuration`** as listed.
- [ ] **Step 2: Navigation**: in `Shell.tsx` replace the `nav` constant with `function navFor(b: Business)` returning the current five entries for a restaurant and, for a salon, `[{ to: '/bookings', label: 'Appointments' }, { to: '/inbox', label: 'Inbox' }, { to: '/menu', label: 'Services' }, { to: '/safety', label: 'Safety log' }]`; the render uses `navFor(business)`.
- [ ] **Step 3: Home route**: in `App.tsx` add `function Home() { const { business } = useBusiness(); return isSalon(business) ? <Navigate to="/bookings" replace /> : <Orders /> }` and use it as the index element.
- [ ] **Step 4: Build**: `cd dashboard && npm run build` passes (type check included).
- [ ] **Step 5: Commit** with "Show the salon its own navigation".

### Task 4: Appointments on the Bookings page

**Files:**
- Modify: `dashboard/src/pages/Bookings.tsx`

**Interfaces:**
- Consumes: Task 3 types, `fmtDuration`, `isSalon`; `chime` from `../lib/chime`.

- [ ] **Step 1: Load stylists**: alongside bookings, `supabase.from('staff').select('*').eq('business_id', business.id)` into `staff: Staff[]`; `const stylistName = (b: Booking) => staff.find((s) => s.id === b.staff_id)?.name ?? null`. No join on bookings, so realtime rows render the same way.
- [ ] **Step 2: Chime**: in the `useRealtime` callback, when `payload.eventType === 'INSERT'` and the new row's `status === 'confirmed'`, call `chime()` (both kinds; the restaurant gains the bell for table bookings too).
- [ ] **Step 3: Salon rendering** behind `const salon = isSalon(business)`: `PageTitle` "Appointments" (subtitle unchanged); the day header count reads `N appointments` (confirmed plus seated) instead of guests; the status map labels become Booked / In the chair / No show / Cancelled; the card's big line is `${fmtTime(b.booking_at)} to ${fmtTime(b.ends_at ?? b.booking_at)}`, the right column shows `b.service_name` in bold with `fmtDuration` under it and a `Badge tone="green"` with the stylist's name; the guests block and the seats line are hidden; the buttons read Arrived (to `seated`), No show, Cancel; the undo reads "Undo arrived"; the empty state reads "No appointments in the next week" with hint "Appointments booked through the chat show up here as they're confirmed."; the cancel dialog body reads "The time will be freed for other customers. The customer won't be told automatically." Restaurant rendering is unchanged.
- [ ] **Step 4: Build** passes.
- [ ] **Step 5: Commit** with "Show salon appointments with stylist and service".

### Task 5: Services on the Menu page

**Files:**
- Modify: `dashboard/src/pages/Menu.tsx`

- [ ] **Step 1: Draft**: add `duration_min: string` to `Draft`, `''` in `emptyDraft`, `String(m.duration_min ?? '')` in `toDraft`, and `duration_min: d.duration_min.trim() === '' ? null : Number(d.duration_min)` in the saved row.
- [ ] **Step 2: Form**: `ItemForm` takes `salon: boolean`; when true it shows `<Field label="Takes (minutes)" hint="How long the stylist is busy, for example 90">` with a number input (`min={15}`, `step={15}`), required, and the problems list adds "Duration must be 15 minutes or more" when missing or below 15; the "Available to order" checkbox label reads "Available to book" and the submit button "Save service".
- [ ] **Step 3: Page copy** when `isSalon(business)`: title "Services", button "Add service", the intro "The AI reads this list live. Mark a service unavailable and it stops offering it straight away.", form titles "Add service" / "Edit service", the delete dialog "Delete service" and body "It disappears from the services list and the AI stops offering it. Past appointments keep their service names."; each card shows `fmtDuration(m.duration_min)` in `text-ink-soft` next to the price when set; the sold out badge reads `N unavailable`.
- [ ] **Step 4: Build** passes.
- [ ] **Step 5: Commit** with "Edit salon services with a duration".

### Task 6: Web chat: appointment card and salon copy

**Files:**
- Modify: `dashboard/src/pages/Chat.tsx:30-36,200-208,404-414`, `dashboard/src/lib/public.ts:33-43`

- [ ] **Step 1: Types**: `ChatResponse.booking` becomes `(Booking & { staff_name?: string | null }) | null`; the message type's `booking` matches.
- [ ] **Step 2: Quick actions and intro**: when `business.kind === 'salon'` the quick action list is `[{ label: 'Our services', text: 'What services do you offer?' }, { label: 'Book an appointment', text: 'I would like to book an appointment' }]` and the intro reads "Ask about our services or book an appointment. Write in whichever language you like." (keep the existing restaurant list and intro otherwise).
- [ ] **Step 3: Card**: `BookingCard` renders, when `b.service_name` is set, title "Appointment booked", the big line `fmtDateTime(b.booking_at)`, then `${b.service_name} with ${b.staff_name ?? 'the salon'}` plus `about ${fmtDuration(minutes)}` where minutes come from `ends_at` minus `booking_at`, then `for ${b.customer_name}`; otherwise the table card as today.
- [ ] **Step 4: Build** passes.
- [ ] **Step 5: Commit** with "Show an appointment card in the web chat".

### Task 7: Deploy, check and hand over

- [ ] **Step 1: Deploy the dashboard**: `cd dashboard && npm run deploy` (never `--force`). Note the deployment URL.
- [ ] **Step 2: Public pages in the browser pane**: open `/chat/mai-tino-salon` on the deployed site, tap "Book an appointment", book cornrows with Nomsa on the next open day at the first offered time, name "Browser test"; expect the appointment card with "Cornrows with Nomsa". Open `/chat/kwa-gogo` and confirm the table quick action and intro are unchanged. Delete the test rows as in Task 2 Step 7 (`customer_ref` from local storage `bvunza.customer_ref` style key, or by `customer_name = 'Browser test'`).
- [ ] **Step 3: Ask the user to check the signed-in pages** in their browser with the salon selected: Appointments shows the phone booking, Services lists seven with durations, Orders is gone, and Kwa Gogo still opens on Orders.
- [ ] **Step 4: Phone test**: the user sends TINO then books in Shona from WhatsApp; read the n8n execution and the function logs; fix anything found; recommit.
- [ ] **Step 5: Open the PR** from `feat/salon-appointments` to `master` titled "Book salon appointments with real stylist availability"; the user merges.
