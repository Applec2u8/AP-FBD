-- Migration: Per-template SHA-256 Media Index Map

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
