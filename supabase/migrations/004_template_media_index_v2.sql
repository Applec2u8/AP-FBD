-- Migration 004: Strict Index Map v2 (user_id + template_id + storage_provider + content_sha256)
-- Adds version & updated_at for tracking modified-file replacements with the same filename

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

create index if not exists idx_template_media_user_provider_name
  on public.template_media_index(user_id, template_id, storage_provider, file_name);
