-- Per-user browser device identity storage for AP-FBD Local Media origin stamping.
-- Stores locked browser prefix + user-editable random device_alias (duplicates allowed).

create table if not exists public.browser_device_identities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  license_key text not null default '',
  browser_key text not null,
  browser_display_name text not null,
  device_alias text not null,
  origin_hint text not null default '',
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_browser_device_identities_unique
  on public.browser_device_identities (user_id, browser_key, origin_hint);

alter table public.browser_device_identities enable row level security;

drop policy if exists "Users read own browser identities" on public.browser_device_identities;
create policy "Users read own browser identities"
  on public.browser_device_identities
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users insert own browser identities" on public.browser_device_identities;
create policy "Users insert own browser identities"
  on public.browser_device_identities
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own browser identities" on public.browser_device_identities;
create policy "Users update own browser identities"
  on public.browser_device_identities
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own browser identities" on public.browser_device_identities;
create policy "Users delete own browser identities"
  on public.browser_device_identities
  for delete
  to authenticated
  using (auth.uid() = user_id);
