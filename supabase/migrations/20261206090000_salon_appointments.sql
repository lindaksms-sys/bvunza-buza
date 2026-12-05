-- Salon appointments: stylists, service durations, opening hours and the appointment columns on bookings.
-- A stylist takes one client at a time, so the exclusion constraint makes a double booking impossible.
-- The seed at the end is for the demo salon (mai-tino-salon) only and does nothing on a rerun.

create extension if not exists btree_gist;

create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.staff enable row level security;
drop policy if exists "members all staff" on public.staff;
create policy "members all staff" on public.staff
  for all using (public.is_member(business_id)) with check (public.is_member(business_id));

alter table public.menu_items add column if not exists duration_min int;
alter table public.businesses add column if not exists hours jsonb;
alter table public.bookings add column if not exists staff_id uuid references public.staff(id) on delete set null;
alter table public.bookings add column if not exists menu_item_id uuid references public.menu_items(id) on delete set null;
alter table public.bookings add column if not exists service_name text;
alter table public.bookings add column if not exists ends_at timestamptz;

-- Two live appointments on the same stylist can't overlap. Table bookings (no stylist) aren't affected.
alter table public.bookings drop constraint if exists bookings_staff_no_overlap;
alter table public.bookings add constraint bookings_staff_no_overlap
  exclude using gist (staff_id with =, tstzrange(booking_at, ends_at) with &&)
  where (staff_id is not null and status in ('confirmed', 'seated'));

-- Demo seed for Mai Tino Hair Studio.
do $$
declare
  v_id uuid;
begin
  select id into v_id from public.businesses where slug = 'mai-tino-salon';
  if v_id is null then
    return;
  end if;

  -- Tue to Sat, 8am to 6pm, keyed by ISO weekday (1 is Monday).
  update public.businesses
    set hours = '{"2":["08:00","18:00"],"3":["08:00","18:00"],"4":["08:00","18:00"],"5":["08:00","18:00"],"6":["08:00","18:00"]}'::jsonb
    where id = v_id and hours is null;

  insert into public.staff (business_id, name, sort) select v_id, 'Mai Tino', 1
    where not exists (select 1 from public.staff where business_id = v_id and name = 'Mai Tino');
  insert into public.staff (business_id, name, sort) select v_id, 'Rudo', 2
    where not exists (select 1 from public.staff where business_id = v_id and name = 'Rudo');
  insert into public.staff (business_id, name, sort) select v_id, 'Nomsa', 3
    where not exists (select 1 from public.staff where business_id = v_id and name = 'Nomsa');

  insert into public.menu_items (business_id, category, name, name_sn, name_nd, price_usd, duration_min, available, sort)
    select v_id, 'Braids', 'Box braids', 'Mabhokisi', 'Ama-box braids', 35, 240, true, 1
    where not exists (select 1 from public.menu_items where business_id = v_id and name = 'Box braids');
  insert into public.menu_items (business_id, category, name, name_sn, name_nd, price_usd, duration_min, available, sort)
    select v_id, 'Braids', 'Knotless braids', 'Knotless', 'Ama-knotless', 45, 300, true, 2
    where not exists (select 1 from public.menu_items where business_id = v_id and name = 'Knotless braids');
  insert into public.menu_items (business_id, category, name, name_sn, name_nd, price_usd, duration_min, available, sort)
    select v_id, 'Braids', 'Cornrows', 'Mitsetse', 'Imilayini', 12, 90, true, 3
    where not exists (select 1 from public.menu_items where business_id = v_id and name = 'Cornrows');
  insert into public.menu_items (business_id, category, name, name_sn, name_nd, price_usd, duration_min, available, sort)
    select v_id, 'Hair', 'Wash and set', 'Kugeza nekugadzira', 'Ukugeza lokulungisa', 10, 60, true, 4
    where not exists (select 1 from public.menu_items where business_id = v_id and name = 'Wash and set');
  insert into public.menu_items (business_id, category, name, name_sn, name_nd, price_usd, duration_min, available, sort)
    select v_id, 'Hair', 'Relaxer and treatment', 'Relaxer', 'I-relaxer', 15, 90, true, 5
    where not exists (select 1 from public.menu_items where business_id = v_id and name = 'Relaxer and treatment');
  insert into public.menu_items (business_id, category, name, name_sn, name_nd, price_usd, duration_min, available, sort)
    select v_id, 'Hair', 'Kids'' cornrows', 'Mitsetse yevana', 'Imilayini yabantwana', 8, 60, true, 6
    where not exists (select 1 from public.menu_items where business_id = v_id and name = 'Kids'' cornrows');
  insert into public.menu_items (business_id, category, name, name_sn, name_nd, price_usd, duration_min, available, sort)
    select v_id, 'Nails', 'Gel nails', 'Nzara dzegel', 'Inzipho ze-gel', 15, 60, true, 7
    where not exists (select 1 from public.menu_items where business_id = v_id and name = 'Gel nails');
end $$;
