-- Owner-editable prices and package names (Admin → Packages & Prices).
-- One row per client. The site build reads it (anon key) and bakes the values
-- into every page; see scripts/fetch-site-content.mjs and src/lib/siteContent.ts.

-- Single source for "is this a Tiki admin" in the database.
-- Keep emails in sync with src/lib/adminAllowlist.ts.
create or replace function public.tiki_is_admin()
returns boolean
language sql
stable
as $$
  select coalesce((auth.jwt() ->> 'email') in ('jeffrobert78@gmail.com', 'contact.aigenda@gmail.com'), false);
$$;

create table if not exists public.tiki_site_content (
  client_id uuid primary key,
  pricing jsonb not null,
  packages jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text
);

alter table public.tiki_site_content enable row level security;

-- Prices are public information; the build reads them with the anon key.
drop policy if exists "tiki_site_content_select" on public.tiki_site_content;
create policy "tiki_site_content_select"
  on public.tiki_site_content for select
  to anon, authenticated
  using (true);

-- The auth pool is shared with other sites, so writes need the admin allowlist,
-- not just a login.
drop policy if exists "tiki_site_content_update" on public.tiki_site_content;
create policy "tiki_site_content_update"
  on public.tiki_site_content for update
  to authenticated
  using (public.tiki_is_admin())
  with check (public.tiki_is_admin());

-- Visitor stats read rule now uses the shared admin check.
drop policy if exists "tiki_page_views_admin_select" on public.tiki_page_views;
create policy "tiki_page_views_admin_select"
  on public.tiki_page_views for select
  to authenticated
  using (public.tiki_is_admin());

-- Seed with the prices live on the site as of Dec 19 2026.
insert into public.tiki_site_content (client_id, pricing, packages, updated_by)
values (
  'a8c9295f-6dd9-4ef8-916a-ba79f966368b',
  '{"hourlyRate": 225, "minHours": 3, "includedGuests": 14, "maxGuests": 18, "extraGuestFee": 60}',
  '{
    "new-river":   {"name": "New River Historic Cruise", "tagline": "Cruise through downtown Fort Lauderdale with a touch of local history", "minHours": 3},
    "north-bound": {"name": "Northbound Sandbar & Scenic Cruise", "tagline": "Swim, float, and relax at a Fort Lauderdale sandbar", "minHours": 3},
    "las-olas":    {"name": "Las Olas & Intracoastal Party Cruise", "tagline": "Luxury views with a social, high-energy vibe", "minHours": 3},
    "corporate":   {"name": "Corporate & Private Event Cruise", "tagline": "A unique setting for team outings and client events", "minHours": 3},
    "sunset":      {"name": "2-Hour Morning & Sunset Cruises", "tagline": "Short, scenic, and easy to fit into your day", "minHours": 2},
    "pontoon":     {"name": "Pontoon Boat Rental", "tagline": "Rent the boat by the hour and make it your day", "minHours": 3}
  }',
  'seed'
)
on conflict (client_id) do nothing;
