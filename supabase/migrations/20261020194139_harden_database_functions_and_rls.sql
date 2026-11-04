alter function public.set_updated_at() set search_path = '';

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
