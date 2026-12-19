-- Migration: Add job_item_retries table for Real Request & Retry Trace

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

create index if not exists idx_job_item_retries_item on public.job_item_retries(job_item_id, created_at desc);
create index if not exists idx_job_item_retries_req on public.job_item_retries(request_id);
