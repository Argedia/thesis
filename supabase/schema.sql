-- Bootstrap schema for fresh Supabase projects.
-- Safe to re-run:
-- - does NOT drop tables
-- - does recreate policies using `drop policy if exists`
-- Prefer adding future changes as new files under `supabase/migrations/`.

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create table if not exists public.levels (
  id text primary key,
  owner_user_id uuid not null default auth.uid(),
  title text not null,
  definition jsonb not null,
  published boolean not null default true,
  author_name text,
  difficulty text,
  description text,
  structures_used text[] not null default '{}',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists levels_set_updated_at on public.levels;
create trigger levels_set_updated_at
before update on public.levels
for each row
execute function public.set_updated_at();

create table if not exists public.level_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  session_id uuid not null,
  level_id text not null,
  level_title text not null,
  outcome text,
  step_count integer not null default 0,
  elapsed_ms integer not null default 0,
  operation_usage jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default timezone('utc', now()),
  ended_at timestamptz
);

create index if not exists level_attempts_level_id_idx on public.level_attempts(level_id);
create index if not exists level_attempts_user_id_idx on public.level_attempts(user_id);
create index if not exists level_attempts_started_at_idx on public.level_attempts(started_at desc);

create table if not exists public.interaction_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  attempt_id uuid references public.level_attempts(id) on delete set null,
  session_id uuid not null,
  level_id text,
  event_type text not null,
  event_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists interaction_logs_level_id_idx on public.interaction_logs(level_id);
create index if not exists interaction_logs_attempt_id_idx on public.interaction_logs(attempt_id);
create index if not exists interaction_logs_created_at_idx on public.interaction_logs(created_at desc);

create table if not exists public.user_progress (
  user_id uuid not null default auth.uid(),
  level_id text not null,
  completed_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, level_id)
);

create table if not exists public.user_progress_state (
  user_id uuid primary key default auth.uid(),
  last_played_level_id text,
  updated_at timestamptz not null default timezone('utc', now())
);

create or replace view public.level_public_stats with (security_invoker = true) as
select
  level_id,
  count(*) filter (where ended_at is not null) as attempts_finished,
  count(*) filter (where outcome = 'success') as attempts_successful,
  round(
    (
      count(*) filter (where outcome = 'success')::numeric
      / nullif(count(*) filter (where ended_at is not null), 0)
    ),
    4
  ) as success_rate,
  round(avg(step_count) filter (where ended_at is not null), 2) as avg_steps,
  round(avg(elapsed_ms) filter (where ended_at is not null), 2) as avg_elapsed_ms
from public.level_attempts
group by level_id;

alter table public.levels enable row level security;
alter table public.level_attempts enable row level security;
alter table public.interaction_logs enable row level security;
alter table public.user_progress enable row level security;
alter table public.user_progress_state enable row level security;

grant usage on schema public to anon, authenticated;
grant select on public.levels to anon, authenticated;
grant insert, update, delete on public.levels to authenticated;
grant select, insert, update on public.level_attempts to authenticated;
grant select, insert on public.interaction_logs to authenticated;
grant select, insert, update on public.user_progress to authenticated;
grant select, insert, update on public.user_progress_state to authenticated;
revoke insert, update on public.level_attempts from anon;
revoke insert on public.interaction_logs from anon;
revoke delete on public.user_progress from authenticated;
revoke delete on public.user_progress_state from authenticated;
revoke all on public.level_public_stats from anon, authenticated;

drop policy if exists "levels_select_published" on public.levels;
create policy "levels_select_published"
on public.levels
for select
to anon, authenticated
using (published = true or owner_user_id = (select auth.uid()));

drop policy if exists "levels_insert_own" on public.levels;
create policy "levels_insert_own"
on public.levels
for insert
to authenticated
with check (
  owner_user_id = (select auth.uid())
  and ((select auth.jwt())->>'is_anonymous')::boolean is false
);

drop policy if exists "levels_update_own" on public.levels;
create policy "levels_update_own"
on public.levels
for update
to authenticated
using (
  owner_user_id = (select auth.uid())
  and ((select auth.jwt())->>'is_anonymous')::boolean is false
)
with check (
  owner_user_id = (select auth.uid())
  and ((select auth.jwt())->>'is_anonymous')::boolean is false
);

drop policy if exists "levels_delete_own" on public.levels;
create policy "levels_delete_own"
on public.levels
for delete
to authenticated
using (
  owner_user_id = (select auth.uid())
  and ((select auth.jwt())->>'is_anonymous')::boolean is false
);

drop policy if exists "attempts_select_own" on public.level_attempts;
create policy "attempts_select_own"
on public.level_attempts
for select
to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "attempts_insert_own" on public.level_attempts;
create policy "attempts_insert_own"
on public.level_attempts
for insert
to authenticated
with check (user_id = (select auth.uid()));

drop policy if exists "attempts_update_own" on public.level_attempts;
create policy "attempts_update_own"
on public.level_attempts
for update
to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

drop policy if exists "user_progress_own" on public.user_progress;
drop policy if exists "user_progress_select_own" on public.user_progress;
create policy "user_progress_select_own"
on public.user_progress
for select
to authenticated
using (
  user_id = (select auth.uid())
  and ((select auth.jwt())->>'is_anonymous')::boolean is false
);

drop policy if exists "user_progress_insert_own" on public.user_progress;
create policy "user_progress_insert_own"
on public.user_progress
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and ((select auth.jwt())->>'is_anonymous')::boolean is false
);

drop policy if exists "user_progress_update_own" on public.user_progress;
create policy "user_progress_update_own"
on public.user_progress
for update
to authenticated
using (
  user_id = (select auth.uid())
  and ((select auth.jwt())->>'is_anonymous')::boolean is false
)
with check (
  user_id = (select auth.uid())
  and ((select auth.jwt())->>'is_anonymous')::boolean is false
);

drop policy if exists "user_progress_delete_own" on public.user_progress;

drop policy if exists "user_progress_state_own" on public.user_progress_state;
drop policy if exists "user_progress_state_select_own" on public.user_progress_state;
create policy "user_progress_state_select_own"
on public.user_progress_state
for select
to authenticated
using (
  user_id = (select auth.uid())
  and ((select auth.jwt())->>'is_anonymous')::boolean is false
);

drop policy if exists "user_progress_state_insert_own" on public.user_progress_state;
create policy "user_progress_state_insert_own"
on public.user_progress_state
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and ((select auth.jwt())->>'is_anonymous')::boolean is false
);

drop policy if exists "user_progress_state_update_own" on public.user_progress_state;
create policy "user_progress_state_update_own"
on public.user_progress_state
for update
to authenticated
using (
  user_id = (select auth.uid())
  and ((select auth.jwt())->>'is_anonymous')::boolean is false
)
with check (
  user_id = (select auth.uid())
  and ((select auth.jwt())->>'is_anonymous')::boolean is false
);

drop policy if exists "user_progress_state_delete_own" on public.user_progress_state;

drop policy if exists "logs_select_own" on public.interaction_logs;
create policy "logs_select_own"
on public.interaction_logs
for select
to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "logs_insert_own" on public.interaction_logs;
create policy "logs_insert_own"
on public.interaction_logs
for insert
to authenticated
with check (user_id = (select auth.uid()));
