# Salon appointments design

Date: 5 December 2026. Business: `mai-tino-salon` (Mai Tino Hair Studio), the second demo business.

## Intent

A customer texts TINO on WhatsApp, or opens the web chat, in Shona, Ndebele or English, and books a hair or nail appointment: a service, a stylist, a day and a time. The assistant only offers times the stylist is actually free for, so double booking can't happen. The appointment appears on the salon's dashboard the moment it's made. This is the "it works for a salon too" clip of the hackathon demo, next to the main Kwa Gogo story, and the moment that should make a judge sit up is the assistant saying a stylist is busy and offering her next free times as buttons.

## Goals

- A full booking through chat: service, stylist (or any), day, time, name, confirm, booked.
- Real availability: each stylist takes one client at a time, services have a duration, offered times fit inside opening hours and don't overlap that stylist's other appointments.
- The dashboard for a salon shows appointments (time to end time, customer, service, stylist) and services (with duration), and hides the kitchen board.
- The web chat shows an appointment card instead of a table card.
- Kwa Gogo behaves exactly as today.

## Non-goals

- Cancelling or moving an appointment in chat. The assistant hands over to staff for that; staff cancel from the dashboard.
- A stylist editor in the dashboard. Stylists are seeded for the demo.
- Reminders, deposits or EcoCash for appointments, per-stylist working hours, walk-ins, multi-service appointments.
- Any change to the n8n workflow. TINO already routes to the salon.

## Anti-goals

- Offering a time that then fails to book. The slot list and the booking must use the same check and the database must refuse an overlap even if two customers race.
- Letting the salon take food orders. The order tools must not be offered to the salon's assistant at all.
- Slowing Kwa Gogo's replies: no extra queries on the restaurant path.

## Constraints

- British English, no em dashes, no comma before "and", contractions, in UI copy, comments and docs.
- Harare time everywhere (UTC+2, no DST). The slot grid is 30 minutes.
- Tap options: at most 10 items, each at most 24 characters, Shona or Ndebele wording where natural, service names as written in the catalogue.
- Secrets don't move. The chat function keeps using the service role; the dashboard keeps going through RLS.
- The repo goes public: no keys in the seed.

## Approaches considered

1. **Extend what's there** (chosen). Services are `menu_items` with a new `duration_min`. A new `staff` table holds stylists. `bookings` gains stylist, service and end time columns and an exclusion constraint. The chat function gets two salon tools and a salon prompt branch. The dashboard's Bookings and Menu pages learn the salon shape. Trade-off: `bookings` carries both table and appointment shapes, `party_size` stays as 1 for appointments. Gain: realtime, RLS, the inbox, the widget card and the audit log all keep working with no new wiring.
2. **Separate `appointments` and `services` tables and pages.** Cleaner model, but it duplicates the Bookings page, the realtime channel, the RLS policies, the widget's response handling and the audit, for a demo with two businesses. Rejected for cost.
3. **No schema change**: stylists as a JSON column on the business, durations in `tags`. Fastest, but the dashboard can't edit durations sensibly and there's no database guard against double booking, which is the one thing the demo promises. Rejected.

## The design

### Data

New migration `supabase/migrations/20261206090000_salon_appointments.sql`:

- `create extension if not exists btree_gist;`
- `public.staff`: `id uuid pk default gen_random_uuid()`, `business_id uuid not null references businesses on delete cascade`, `name text not null`, `active boolean not null default true`, `sort int not null default 0`, `created_at timestamptz default now()`. RLS on, one policy: members of the business can select, insert, update, delete (`public.is_member(business_id)`).
- `menu_items.duration_min int null` (null for dishes).
- `businesses.hours jsonb null`: opening hours by ISO weekday, e.g. `{"2":["08:00","18:00"],"3":["08:00","18:00"],"4":["08:00","18:00"],"5":["08:00","18:00"],"6":["08:00","18:00"]}`. A missing day is closed. `opening_hours` (free text) stays for display. Kwa Gogo's stays null and nothing reads it there.
- `bookings` gains `staff_id uuid null references staff on delete set null`, `menu_item_id uuid null references menu_items on delete set null`, `service_name text null`, `ends_at timestamptz null`. Table bookings leave all four null.
- Exclusion constraint `bookings_staff_no_overlap`: `exclude using gist (staff_id with =, tstzrange(booking_at, ends_at) with &&) where (staff_id is not null and status in ('confirmed','seated'))`.
- The dashboard needs the stylist's name next to a booking: the Bookings page loads the business's `staff` rows once and looks the name up by `staff_id`, so a realtime insert (which carries no join) renders the same way as a loaded row.

Seed, in the same migration, applied to the live project (the two businesses share it, as every migration so far). The live `mai-tino-salon` row already has `kind = 'salon'`, no menu items, no staff and no bookings, so the seed only inserts; it's idempotent by business slug plus name (`where not exists` a staff row or a menu item with that name for that business), so a rerun changes nothing:

- `businesses` where slug = `mai-tino-salon`: `hours` as above (Tue to Sat, 8am to 6pm).
- Staff: Mai Tino (sort 1), Rudo (2), Nomsa (3).
- Services (category, name, Shona, Ndebele, price, minutes). The Shona and Ndebele names are my placeholders; the user corrects them if they know better:
  - Braids: Box braids, `Mabhokisi`, `Ama-box braids`, $35, 240
  - Braids: Knotless braids, `Knotless`, `Ama-knotless`, $45, 300
  - Braids: Cornrows, `Mitsetse`, `Imilayini`, $12, 90
  - Hair: Wash and set, `Kugeza nekugadzira`, `Ukugeza lokulungisa`, $10, 60
  - Hair: Relaxer and treatment, `Relaxer`, `I-relaxer`, $15, 90
  - Hair: Kids' cornrows, `Mitsetse yevana`, `Imilayini yabantwana`, $8, 60
  - Nails: Gel nails, `Nzara dzegel`, `Inzipho ze-gel`, $15, 60

### Chat function (`supabase/functions/chat/index.ts`)

- `isSalon = b.kind === "salon"`.
- The tools passed to the model depend on the kind. Restaurant: as today. Salon: `find_slots`, `book_appointment`, `handoff_to_staff` only.
- `find_slots({ menu_item_id, date, staff_id?, after? })`: `date` is `YYYY-MM-DD` Harare; `after` is an optional `HH:MM` and only starts at or after it are considered (for "later times"). Loads the service (must be available, must have a duration), the active stylists (one if `staff_id` given), the day's hours from `businesses.hours` (closed day: `{ ok: false, error: "Closed that day" }`), and every confirmed or seated booking for those stylists that day. Walks the 30 minute grid from opening to closing; a start is free for a stylist when start is at least 30 minutes from now, start plus duration is at or before closing and the range doesn't overlap any of that stylist's bookings. Returns `{ ok: true, date, service, duration_min, slots: [{ time: "HH:MM", staff_id, staff_name }], more: boolean }`, at most 9 slots: when `staff_id` was given, that stylist's first 9 free starts; when not, for each free start the first free stylist in sort order, first 9. `more` is true when free starts remain after the last one returned; the model then adds `Later times` as the last choice and, when tapped, calls `find_slots` again with `after` set to the last time offered. Empty `slots` means fully booked that day; the tool says so in `note` and the model should offer another day.
- `book_appointment({ menu_item_id, date, time, customer_name, staff_id?, staff_name?, notes? })`: validates the date and time as `book_table` does and computes `ends_at = booking_at + duration`. The stylist is resolved server-side: `staff_id` if given, else `staff_name` matched case-insensitively against the active stylists, else the first stylist in sort order who's free at that time (so "Any stylist" needs no id to survive across turns; tool results aren't replayed into the model's history, only reply text and option titles are). It then repeats the same free check for that stylist (so a stale slot from an earlier `find_slots` is caught) and inserts with `party_size = 1`, `service_name`, `menu_item_id`, `staff_id`, `ends_at`. A `23P01` (exclusion violation) from the insert returns `{ ok: false, error: "That time has just been taken, offer another" }`. On success sets `ctx.booking` to the row plus `staff_name` and returns `{ ok: true, booking_id, when_harare, ends_harare, service, staff_name, price_usd }`.
- The response's `booking` object is the row plus `staff_name` (both channels).
- Prompt for a salon replaces the order and table sections with:

  ```
  SERVICES (only these exist; never invent services or prices)
  - id:… | Braids | Box braids (Shona: …; Ndebele: …) | $35.00 | 240 min | available
  STYLISTS (id | name): id:… | Mai Tino; id:… | Rudo; id:… | Nomsa. Each takes one client at a time.

  HOW TO BOOK AN APPOINTMENT
  1. Help them pick a service. Offer the categories, then the services with price and how long it takes.
  2. Ask which stylist: [[choices: Mai Tino | Rudo | Nomsa | Any stylist]]
  3. Ask which day: [[choices: Today | Tomorrow | Another day]]. Convert to YYYY-MM-DD in Harare time.
  4. Call find_slots. Offer the returned times as choices exactly as returned (HH:MM). When they said any stylist, name the stylist next to each time in the text ("10:30 with Rudo") and pass that stylist's name to book_appointment. If more is true, add Later times as the last choice. If none, say the day is full or closed and offer another day.
  5. Ask their name.
  6. Read back service, stylist, day, time, price and how long, then: [[choices: Yes, book it | Change something]]
  7. Only after they confirm, call book_appointment. Then confirm the appointment and say the salon will message if anything changes.
  Never promise a time find_slots didn't return. To cancel or move an appointment, call handoff_to_staff.
  ```

  The TAP OPTIONS block keeps the general rules and swaps the restaurant list for: categories, services, stylists, days, times, confirmation. The SAFETY block's last line becomes "this business, its services and appointments". The menu rendering adds `| N min` when a duration exists.
- `guessLang` and the voice path are untouched; voice notes already work for any business.

### Dashboard (`dashboard/`)

- `types.ts`: `Business.kind` unchanged, add `hours: Record<string, [string, string]> | null`; `MenuItem.duration_min: number | null`; `Booking` adds `staff_id`, `menu_item_id`, `service_name`, `ends_at` (all nullable) and optional `staff: { name: string } | null`; new `Staff` type.
- `Shell.tsx`: the nav is built from the business: for a salon, Orders is dropped and Menu is labelled Services. The index route renders `Orders` for a restaurant and redirects to `/bookings` for anything else (a tiny `Home` component in `App.tsx`).
- `Bookings.tsx`: for a salon the title is Appointments, the day header counts appointments, each card shows `08:00 to 10:00`, the customer's name, the service and a stylist badge, the status labels are Booked, In the chair, No show, Cancelled and the buttons are Arrived (to `seated`), No show, Cancel. A new confirmed booking arriving by realtime plays the same chime Orders uses (for the restaurant's table bookings too, since the hook is shared). The seats-against-capacity line is restaurant only. Loads `staff` once for name lookup on realtime rows.
- `Menu.tsx`: for a salon the title is Services, the add button says Add service, the form has a "Takes (minutes)" number field that saves to `duration_min` and cards show it as `1 h 30`. Restaurants don't see the field.
- `Chat.tsx` widget card: when `service_name` is set the card reads "Appointment booked", the big line is the day and time, then `Box braids with Rudo, about 4 h, $35.00`, then `for <name>`. Otherwise the table card as today.
- `public.ts`: `ChatResponse.booking` type carries the new fields and `staff_name`.

### Verification (what the plan tests)

- Web test against the live function with `business: "mai-tino-salon"`: a Shona booking for box braids with Rudo tomorrow at 10 gets a row with `ends_at` four hours later and `staff_id` = Rudo; a second booking for Rudo at 11 the same day is refused by `find_slots` (not offered) and by `book_appointment` (exclusion) if forced.
- A closed day (Sunday or Monday) returns no slots and the assistant offers another day.
- Kwa Gogo: a text order and a table booking still work unchanged.
- Dashboard: the owner account (the user's) is already a member of both businesses, so no membership seed. The builder verifies with a type check and a production build, plus SQL checks that the seed and RLS behave; the signed-in pages are checked by the user in their own browser (the test account can't be driven from here, see the project memory): Appointments shows the booking under tomorrow with Rudo; Services shows seven services with durations; Orders isn't in the nav. Switching to Kwa Gogo shows Orders again.
- The user sends TINO then books from the phone; the clip is recorded.

## Left to the builder

- Exact wording of the Shona and Ndebele lines in the prompt examples.
- How the slot grid handles a service longer than the remaining day (simply no slots).
- Card layout details within the existing `ui.tsx` pieces.

## Calls I made

- Services live in `menu_items`, not a new table.
- `party_size` stays `not null`; appointments store 1.
- Stylists are seeded, not edited in the UI.
- Cancelling in chat is out; handoff instead.
- Placeholder Shona and Ndebele service names, to be corrected by the user.
- `find_slots` returns 9 slots plus a `more` flag so "Later times" fits in the 10 button limit.
- `book_appointment` resolves the stylist server-side from an id, a name or "first free", because tool results don't survive into later turns.
