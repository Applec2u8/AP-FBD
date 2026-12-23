-- ============================================================================
-- AP-FBD (Facebook Group Relay & Automation Dashboard)
-- FINAL COMPLETE SUPABASE SETUP SQL
-- File: setup_final_2026-12-23_22-03.sql
-- Generated: 2026-12-23 22:03 (+07:00)
-- Safe to run on both brand-new projects and existing AP-FBD databases (idempotent).
-- Includes:
--   • All 9 core tables with strict per-user `user_id` ownership
--   • Template `media_source` ('local' | 'cloud') + MEGA backfill
--   • Index Map v2 (user_id + template_id + storage_provider + content_sha256)
--   • All performance indexes
--   • Strict Row Level Security (RLS) policies on all 9 tables
--   • Supabase Realtime publication for live cross-device queue sync
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Templates (คลังเทมเพลต)
create table if not exists public.templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null,
  category text not null default 'ทั่วไป',
  opening_text text not null default '',
  description text not null default '',
  hashtags jsonb not null default '[]'::jsonb,
  shuffle_hashtags boolean not null default false,
  media jsonb not null default '[]'::jsonb,
  media_source text not null default 'local' check (media_source in ('local', 'cloud')),
  updated_at timestamptz not null default now()
);

-- Upgrade existing templates table if created before migration 005
alter table public.templates
  add column if not exists media_source text not null default 'local';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'templates_media_source_check'
  ) then
    alter table public.templates
      add constraint templates_media_source_check
      check (media_source in ('local', 'cloud'));
  end if;
end $$;

-- Backfill existing templates that already store media on MEGA as 'cloud'
update public.templates
set media_source = 'cloud'
where media_source = 'local'
  and exists (
    select 1
    from jsonb_array_elements(coalesce(media, '[]'::jsonb)) as elem
    where (elem->>'storage_provider') = 'mega'
       or coalesce(elem->>'url', '') ilike '%/functions/v1/mega-storage%'
       or coalesce(elem->>'storage_path', '') ilike 'AP-FBD/%'
  );

-- 2. Group Categories (หมวดหมู่กลุ่ม)
create table if not exists public.group_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null,
  created_at timestamptz not null default now()
);

-- 3. Facebook Groups (รายการกลุ่ม Facebook)
create table if not exists public.facebook_groups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  category_id uuid not null references public.group_categories(id) on delete cascade,
  url text not null,
  label text default '',
  notes text default '',
  requires_approval boolean not null default false,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

-- 4. Relay Rules (ผูกเงื่อนไข & ตารางเวลา)
create table if not exists public.relay_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null default 'Relay Rule',
  template_id uuid references public.templates(id) on delete set null,
  group_category_id uuid references public.group_categories(id) on delete set null,
  schedule_type text not null check (schedule_type in ('now', 'once', 'daily')) default 'now',
  run_at timestamptz,
  repeat_count integer not null default 1,
  anti_spam jsonb not null default '{}'::jsonb,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

-- 5. Job Runs (ประวัติการรันคิว)
create table if not exists public.job_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  relay_rule_id uuid references public.relay_rules(id) on delete set null,
  campaign_title text default '',
  status text not null check (status in ('pending', 'running', 'paused', 'completed', 'stopped', 'failed')) default 'pending',
  created_at timestamptz not null default now()
);

-- 6. Job Items (สถานะรายกลุ่ม)
create table if not exists public.job_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  job_run_id uuid not null references public.job_runs(id) on delete cascade,
  group_url text not null,
  group_label text default '',
  rendered_text text not null default '',
  status text not null check (status in ('pending', 'running', 'success', 'failed', 'skipped')) default 'pending',
  error_note text default '',
  updated_at timestamptz not null default now()
);

-- 7. Job Item Retries (ประวัติ Request / Retry Log)
create table if not exists public.job_item_retries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  attempt_no integer not null default 1,
  job_item_id uuid not null references public.job_items(id) on delete cascade,
  request_id text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued',
  response_note text default '',
  created_at timestamptz not null default now()
);

-- 8. Template Media Index Map v2 (Per-User, Per-Template, Per-Provider SHA-256 Index)
create table if not exists public.template_media_index (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  template_id uuid not null references public.templates(id) on delete cascade,
  content_sha256 text not null,
  storage_provider text not null default 'mega',
  storage_path text not null,
  mega_node_handle text not null default '',
  mega_folder_path text not null default '',
  public_url text not null default '',
  file_name text not null default '',
  media_type text not null default 'image',
  file_size bigint not null default 0,
  sort_order integer not null default 0,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_template_media_user_provider_sha256 unique (user_id, template_id, storage_provider, content_sha256)
);

-- Upgrade existing template_media_index table to v2 if needed
alter table public.template_media_index
  add column if not exists version integer not null default 1,
  add column if not exists updated_at timestamptz not null default now();

alter table public.template_media_index
  drop constraint if exists uq_template_media_sha256,
  drop constraint if exists uq_template_media_user_sha256,
  drop constraint if exists uq_template_media_user_provider_sha256;

alter table public.template_media_index
  add constraint uq_template_media_user_provider_sha256
    unique (user_id, template_id, storage_provider, content_sha256);

-- 9. User Storage Settings (Isolated MEGA Folder Mapping per User)
create table if not exists public.user_storage_settings (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  provider text not null default 'mega',
  mega_root_folder text not null default 'AP-FBD',
  mega_user_folder_path text not null default '',
  mega_user_folder_handle text not null default '',
  updated_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_templates_user on public.templates(user_id, updated_at desc);
create index if not exists idx_facebook_groups_category on public.facebook_groups(user_id, category_id);
create index if not exists idx_job_items_run on public.job_items(user_id, job_run_id);
create index if not exists idx_job_runs_created on public.job_runs(user_id, created_at desc);
create index if not exists idx_job_item_retries_item on public.job_item_retries(user_id, job_item_id, created_at desc);
create index if not exists idx_job_item_retries_req on public.job_item_retries(request_id);
create index if not exists idx_template_media_user_sort on public.template_media_index(user_id, template_id, sort_order);
create index if not exists idx_template_media_user_provider_name on public.template_media_index(user_id, template_id, storage_provider, file_name);

-- Strict Row Level Security (RLS)
alter table public.templates enable row level security;
alter table public.group_categories enable row level security;
alter table public.facebook_groups enable row level security;
alter table public.relay_rules enable row level security;
alter table public.job_runs enable row level security;
alter table public.job_items enable row level security;
alter table public.job_item_retries enable row level security;
alter table public.template_media_index enable row level security;
alter table public.user_storage_settings enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'templates',
    'group_categories',
    'facebook_groups',
    'relay_rules',
    'job_runs',
    'job_items',
    'job_item_retries',
    'template_media_index',
    'user_storage_settings'
  ]
  loop
    execute format('drop policy if exists "Users own %I select" on public.%I', tbl, tbl);
    execute format('drop policy if exists "Users own %I insert" on public.%I', tbl, tbl);
    execute format('drop policy if exists "Users own %I update" on public.%I', tbl, tbl);
    execute format('drop policy if exists "Users own %I delete" on public.%I', tbl, tbl);

    execute format('create policy "Users own %I select" on public.%I for select using (auth.uid() = user_id)', tbl, tbl);
    execute format('create policy "Users own %I insert" on public.%I for insert with check (auth.uid() = user_id)', tbl, tbl);
    execute format('create policy "Users own %I update" on public.%I for update using (auth.uid() = user_id) with check (auth.uid() = user_id)', tbl, tbl);
    execute format('create policy "Users own %I delete" on public.%I for delete using (auth.uid() = user_id)', tbl, tbl);
  end loop;
end $$;

-- Supabase Realtime publication (cross-device / mobile / Side Panel live sync)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'job_runs'
  ) then
    alter publication supabase_realtime add table public.job_runs;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'job_items'
  ) then
    alter publication supabase_realtime add table public.job_items;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'job_item_retries'
  ) then
    alter publication supabase_realtime add table public.job_item_retries;
  end if;
end $$;
