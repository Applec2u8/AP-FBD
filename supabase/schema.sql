-- AP-FBD (Facebook Group Relay & Automation Dashboard)
-- Supabase PostgreSQL Schema

create extension if not exists "pgcrypto";

-- 1. Templates (คลังเทมเพลต)
create table if not exists public.templates (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null default 'ทั่วไป',
  opening_text text not null default '',
  description text not null default '',
  hashtags jsonb not null default '[]'::jsonb,
  shuffle_hashtags boolean not null default false,
  media jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. Group Categories (หมวดหมู่กลุ่ม)
create table if not exists public.group_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

-- 3. Facebook Groups (รายการกลุ่ม Facebook)
create table if not exists public.facebook_groups (
  id uuid primary key default gen_random_uuid(),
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
  relay_rule_id uuid references public.relay_rules(id) on delete set null,
  campaign_title text default '',
  status text not null check (status in ('pending', 'running', 'paused', 'completed', 'stopped', 'failed')) default 'pending',
  created_at timestamptz not null default now()
);

-- 6. Job Items (สถานะรายกลุ่ม)
create table if not exists public.job_items (
  id uuid primary key default gen_random_uuid(),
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
  attempt_no integer not null default 1,
  job_item_id uuid not null references public.job_items(id) on delete cascade,
  request_id text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued',
  response_note text default '',
  created_at timestamptz not null default now()
);

-- Indexes for fast dashboard queries
create index if not exists idx_facebook_groups_category on public.facebook_groups(category_id);
create index if not exists idx_job_items_run on public.job_items(job_run_id);
create index if not exists idx_job_runs_created on public.job_runs(created_at desc);
create index if not exists idx_job_item_retries_item on public.job_item_retries(job_item_id, created_at desc);
create index if not exists idx_job_item_retries_req on public.job_item_retries(request_id);

-- 8. Storage Bucket for Template Media (prevents DB statement timeout from large base64 payloads)
insert into storage.buckets (id, name, public)
values ('template-media', 'template-media', true)
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Public read template-media'
  ) then
    create policy "Public read template-media" on storage.objects for select using (bucket_id = 'template-media');
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Public insert template-media'
  ) then
    create policy "Public insert template-media" on storage.objects for insert with check (bucket_id = 'template-media');
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Public update template-media'
  ) then
    create policy "Public update template-media" on storage.objects for update using (bucket_id = 'template-media');
  end if;
end $$;

-- 9. Template Media Index Map (per-template SHA-256 deduplication)
create table if not exists public.template_media_index (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.templates(id) on delete cascade,
  content_sha256 text not null,
  storage_path text not null,
  public_url text not null default '',
  file_name text not null default '',
  media_type text not null default 'image',
  file_size bigint not null default 0,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint uq_template_media_sha256 unique (template_id, content_sha256)
);

create index if not exists idx_template_media_index_sort
  on public.template_media_index(template_id, sort_order);

-- Optional RLS policies (enable and customize for authenticated multi-user setups)
-- alter table public.templates enable row level security;
-- alter table public.group_categories enable row level security;
-- alter table public.facebook_groups enable row level security;
-- alter table public.relay_rules enable row level security;
-- alter table public.job_runs enable row level security;
-- alter table public.job_items enable row level security;
