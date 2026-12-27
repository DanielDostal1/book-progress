-- One atomic snapshot per reader keeps timer stops and session inserts together.
create table public.reading_logs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null check (revision > 0),
  log jsonb not null check (
    jsonb_typeof(log) = 'object' and log ?& array['books','sessions','selected','timer','goal']
    and jsonb_typeof(log->'books') = 'array' and jsonb_typeof(log->'sessions') = 'array'
  )
);
alter table public.reading_logs enable row level security;
revoke all on public.reading_logs from public, anon, authenticated;
grant select, insert, update (revision, log) on public.reading_logs to authenticated;
create policy "Readers manage their own log" on public.reading_logs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
