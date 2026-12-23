-- Enable Supabase Realtime (postgres_changes) for queue tables
-- so all devices, browsers, mobile views, and Extension Side Panel sync instantly.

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
