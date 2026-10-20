-- Offline-first accounts: permanent users may publish and synchronize progress.
-- Anonymous Auth users remain limited to best-effort analytics.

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

alter view public.level_public_stats set (security_invoker = true);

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
