-- Primer accounts: one row of progress per person, readable and writable only by them.
create table public.progress (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.progress enable row level security;

-- Nobody gets access by default; signed-in people get exactly what the rules below allow.
revoke all on public.progress from anon, authenticated;
grant select, insert, update on public.progress to authenticated;

create policy "Read own progress" on public.progress
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Add own progress" on public.progress
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Update own progress" on public.progress
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
