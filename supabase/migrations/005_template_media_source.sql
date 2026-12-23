-- AP-FBD Migration 005: Add media_source ('local' | 'cloud') to templates
-- Default is 'local' (fastest, stores media in local browser IndexedDB scoped by user_id)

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
