-- Migration: Strict Per-User Isolation (RLS) & MEGA Storage Provider

-- 1. Add user_id to all core tables
alter table public.templates
  add column if not exists user_id uuid references auth.users(id) on delete cascade default auth.uid();

alter table public.group_categories
  add column if not exists user_id uuid references auth.users(id) on delete cascade default auth.uid();

alter table public.facebook_groups
  add column if not exists user_id uuid references auth.users(id) on delete cascade default auth.uid();

alter table public.relay_rules
  add column if not exists user_id uuid references auth.users(id) on delete cascade default auth.uid();

alter table public.job_runs
  add column if not exists user_id uuid references auth.users(id) on delete cascade default auth.uid();

alter table public.job_items
  add column if not exists user_id uuid references auth.users(id) on delete cascade default auth.uid();

alter table public.job_item_retries
  add column if not exists user_id uuid references auth.users(id) on delete cascade default auth.uid();

-- 2. Update template_media_index for per-user MEGA isolation
alter table public.template_media_index
  add column if not exists user_id uuid references auth.users(id) on delete cascade default auth.uid(),
  add column if not exists storage_provider text not null default 'mega',
  add column if not exists mega_node_handle text not null default '',
  add column if not exists mega_folder_path text not null default '';

alter table public.template_media_index
  drop constraint if exists uq_template_media_sha256;

alter table public.template_media_index
  drop constraint if exists uq_template_media_user_sha256;

alter table public.template_media_index
  add constraint uq_template_media_user_sha256 unique (user_id, template_id, content_sha256);

create index if not exists idx_template_media_user_sort
  on public.template_media_index(user_id, template_id, sort_order);

-- 3. Create user_storage_settings for isolated MEGA folder tracking
create table if not exists public.user_storage_settings (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  provider text not null default 'mega',
  mega_root_folder text not null default 'AP-FBD',
  mega_user_folder_path text not null default '',
  mega_user_folder_handle text not null default '',
  updated_at timestamptz not null default now()
);

-- 4. Enable strict Row Level Security (RLS) on all tables
alter table public.templates enable row level security;
alter table public.group_categories enable row level security;
alter table public.facebook_groups enable row level security;
alter table public.relay_rules enable row level security;
alter table public.job_runs enable row level security;
alter table public.job_items enable row level security;
alter table public.job_item_retries enable row level security;
alter table public.template_media_index enable row level security;
alter table public.user_storage_settings enable row level security;

-- Helper block to create per-user RLS policies cleanly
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
