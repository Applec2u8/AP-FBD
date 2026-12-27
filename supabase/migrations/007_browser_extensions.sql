-- Dynamic Browser Extension Store links for AP-FBD Browser Extension Bridge Modal.
-- Allows updating store URLs and publishing status directly in Supabase without redeploying the web app.

create table if not exists public.browser_extensions (
  id text primary key,
  browser text not null unique,
  display_name text not null,
  store_url text,
  status text not null default 'pending' check (status in ('pending', 'published', 'hidden')),
  is_recommended boolean not null default false,
  latest_version text not null default '1.2.5',
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.browser_extensions enable row level security;

drop policy if exists "Public read browser extensions" on public.browser_extensions;
create policy "Public read browser extensions"
  on public.browser_extensions
  for select
  using (true);

insert into public.browser_extensions (id, browser, display_name, store_url, status, is_recommended, latest_version, sort_order)
values
  ('edge', 'edge', 'Microsoft Edge', null, 'pending', true, '1.2.5', 1),
  ('chrome', 'chrome', 'Google Chrome', null, 'pending', false, '1.2.5', 2)
on conflict (id) do nothing;
