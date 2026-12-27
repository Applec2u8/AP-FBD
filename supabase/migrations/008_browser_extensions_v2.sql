-- Upgrade / create public.browser_extensions v2 (idempotent).
-- Enforces:
--   1. PostgreSQL enum `browser_extension_status` ('pending', 'published', 'disabled')
--   2. Strict Single-Main constraint (`is_main = true` allowed on at most 1 row)
--   3. Auto-switch trigger: setting a row to `is_main = true` clears `is_main` on all other rows
--   4. Read-only RLS for clients (SELECT only; no client INSERT/UPDATE/DELETE)
--   5. Future admin RPC helpers (not yet wired to any UI)

do $$
begin
  if not exists (select 1 from pg_type where typname = 'browser_extension_status') then
    create type public.browser_extension_status as enum ('pending', 'published', 'disabled');
  end if;
end $$;

-- Create fresh if table does not exist yet
create table if not exists public.browser_extensions (
  browser_key text primary key,
  display_name text not null,
  store_url text,
  status public.browser_extension_status not null default 'pending',
  latest_version text not null default '1.2.5',
  is_main boolean not null default false,
  zip_url text,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

-- Upgrade path from v1 (007_browser_extensions.sql) if `id` / `is_recommended` exist
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'browser_extensions' and column_name = 'id'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'browser_extensions' and column_name = 'browser_key'
  ) then
    alter table public.browser_extensions rename column id to browser_key;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'browser_extensions' and column_name = 'is_main'
  ) then
    alter table public.browser_extensions add column is_main boolean not null default false;
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'browser_extensions' and column_name = 'is_recommended'
    ) then
      execute 'update public.browser_extensions set is_main = coalesce(is_recommended, false)';
    end if;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'browser_extensions' and column_name = 'zip_url'
  ) then
    alter table public.browser_extensions add column zip_url text;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'browser_extensions' and column_name = 'browser'
  ) then
    alter table public.browser_extensions alter column browser drop not null;
    update public.browser_extensions set browser = browser_key where browser is null;
  end if;

  -- Drop old text check constraint if upgrading status column to enum
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'browser_extensions'
      and column_name = 'status'
      and udt_name <> 'browser_extension_status'
  ) then
    alter table public.browser_extensions drop constraint if exists browser_extensions_status_check;
    update public.browser_extensions
    set status = case
      when lower(status) = 'published' then 'published'
      when lower(status) in ('hidden', 'disabled') then 'disabled'
      else 'pending'
    end;
    alter table public.browser_extensions alter column status drop default;
    alter table public.browser_extensions
      alter column status type public.browser_extension_status
      using status::public.browser_extension_status;
    alter table public.browser_extensions alter column status set default 'pending'::public.browser_extension_status;
  end if;
end $$;

-- Enforce only 1 row with is_main = true before creating the partial unique index
with ranked as (
  select browser_key,
         row_number() over (order by is_main desc, sort_order asc, updated_at desc) as rn
  from public.browser_extensions
  where is_main = true
)
update public.browser_extensions b
set is_main = false
from ranked r
where b.browser_key = r.browser_key and r.rn > 1;

-- Trigger: auto-unset other rows when any row is set to is_main = true
create or replace function public.enforce_single_main_browser_extension()
returns trigger
language plpgsql
as $$
begin
  if new.is_main is true then
    update public.browser_extensions
    set is_main = false, updated_at = now()
    where browser_key <> new.browser_key and is_main = true;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_single_main_browser_extension on public.browser_extensions;
create trigger trg_single_main_browser_extension
before insert or update on public.browser_extensions
for each row
execute function public.enforce_single_main_browser_extension();

-- Unique Partial Index (belt-and-suspenders DB guarantee: at most 1 main row)
create unique index if not exists idx_browser_extensions_single_main
  on public.browser_extensions ((is_main))
  where is_main = true;

-- Ensure store_url is null or starts with http(s)://
alter table public.browser_extensions drop constraint if exists browser_extensions_store_url_check;
alter table public.browser_extensions
  add constraint browser_extensions_store_url_check
  check (store_url is null or trim(store_url) = '' or store_url ~* '^https?://');

-- Strict Read-Only RLS for clients (no INSERT/UPDATE/DELETE policies)
alter table public.browser_extensions enable row level security;

drop policy if exists "Public read browser extensions" on public.browser_extensions;
create policy "Public read browser extensions"
  on public.browser_extensions
  for select
  to anon, authenticated
  using (true);

-- Seed default rows (idempotent — preserves any edited store_url / status)
insert into public.browser_extensions (browser_key, display_name, store_url, status, latest_version, is_main, zip_url, sort_order)
values
  ('edge', 'Microsoft Edge', null, 'pending', '1.2.5', true, null, 1),
  ('chrome', 'Google Chrome', null, 'pending', '1.2.5', false, null, 2)
on conflict (browser_key) do nothing;

-- Future Admin RPC helpers (not wired to any client UI yet; execute via service_role / SQL editor)
create or replace function public.set_main_browser_extension(target_key text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.browser_extensions
  set is_main = (browser_key = target_key),
      updated_at = now();
end;
$$;

revoke execute on function public.set_main_browser_extension(text) from public, anon, authenticated;
grant execute on function public.set_main_browser_extension(text) to service_role;
