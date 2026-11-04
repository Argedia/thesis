do $$
declare
  expected_id constant text := 'campaign-w1-l1-first-contact';
  old_id constant text := 'campaign-w0-l1-first-contact';
begin
  if not exists (
    select 1
    from public.levels
    where id = expected_id and definition->>'id' = expected_id
  ) then
    raise exception 'levels.id or levels.definition.id was not migrated';
  end if;

  if exists (select 1 from public.levels where id = old_id)
    or exists (select 1 from public.level_attempts where level_id = old_id)
    or exists (select 1 from public.interaction_logs where level_id = old_id)
    or exists (select 1 from public.user_progress where level_id = old_id)
    or exists (select 1 from public.user_progress_state where last_played_level_id = old_id)
  then
    raise exception 'an old level ID remains after migration';
  end if;

  if not exists (select 1 from public.level_attempts where level_id = expected_id)
    or not exists (select 1 from public.interaction_logs where level_id = expected_id)
    or not exists (select 1 from public.user_progress_state where last_played_level_id = expected_id)
  then
    raise exception 'a dependent table was not migrated';
  end if;

  if (
    select count(*)
    from public.user_progress
    where user_id = '11111111-1111-4111-8111-111111111111'
      and level_id = expected_id
      and completed_at = '2026-01-01T00:00:00Z'
  ) <> 1 then
    raise exception 'progress collision was not merged using the earliest completion';
  end if;
end;
$$;
