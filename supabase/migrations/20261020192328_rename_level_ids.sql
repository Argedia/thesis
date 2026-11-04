-- Normalize bundled and previously published level identifiers.
-- The migration is data-preserving and fails on ambiguous level collisions.

create temporary table level_id_renames (
  old_id text primary key,
  new_id text not null unique
) on commit drop;

insert into level_id_renames (old_id, new_id)
values
  ('intro-transfer', 'demo-intro-transfer'),
  ('mixed-playground', 'sandbox-mixed-structures'),
  ('hanoi', 'challenge-tower-of-hanoi'),
  ('campaign-w0-l1-first-contact', 'campaign-w1-l1-first-contact'),
  ('campaign-w0-l2-step-and-reset', 'campaign-w1-l2-step-and-reset'),
  ('campaign-w0-l3-read-before-run', 'campaign-w1-l3-read-before-run'),
  ('campaign-w0-l4-onboarding-checkpoint', 'campaign-w1-l4-onboarding-checkpoint'),
  ('campaign-01-stack-top-transfer', 'campaign-w2-l1-stack-top-transfer'),
  ('campaign-02-stack-build-from-scratch', 'campaign-w2-l2-stack-build-from-scratch'),
  ('campaign-w2-1', 'campaign-w2-l3-uncover-and-restore'),
  ('campaign-w2-2', 'campaign-w2-l4-check-before-move'),
  ('campaign-w3-1', 'campaign-w3-l1-front-and-rear'),
  ('campaign-w3-2', 'campaign-w3-l2-rotate-without-reversing'),
  ('campaign-w3-3', 'campaign-w3-l3-while-elements-remain'),
  ('campaign-03-queue-stack-reverse', 'campaign-w3-l4-reverse-queue-with-stack'),
  ('campaign-w4-1', 'campaign-w4-l1-build-from-ends'),
  ('campaign-04-list-trim-edges', 'campaign-w4-l2-trim-edges'),
  ('campaign-w4-2', 'campaign-w4-l3-list-helper'),
  ('campaign-w4-3', 'campaign-w4-l4-reuse-list-helper'),
  ('campaign-w5-1', 'campaign-w5-l1-linear-final-challenge'),
  ('campaign-05-custom-function-helper', 'prototype-custom-function-helper'),
  ('campaign-06-custom-function-mixed', 'prototype-custom-function-mixed'),
  ('campaign-065-synthesis-challenge', 'prototype-synthesis-challenge'),
  ('campaign-07-custom-type-intro', 'prototype-custom-type-intro'),
  ('campaign-08-custom-type-integration', 'prototype-custom-type-integration');

do $$
begin
  if exists (
    select 1
    from level_id_renames renames
    join public.levels old_level on old_level.id = renames.old_id
    join public.levels new_level on new_level.id = renames.new_id
  ) then
    raise exception 'Cannot rename level IDs because both an old ID and its replacement exist';
  end if;
end;
$$;

update public.levels levels
set
  id = renames.new_id,
  definition = jsonb_set(levels.definition, '{id}', to_jsonb(renames.new_id), true)
from level_id_renames renames
where levels.id = renames.old_id;

update public.level_attempts attempts
set level_id = renames.new_id
from level_id_renames renames
where attempts.level_id = renames.old_id;

update public.interaction_logs logs
set level_id = renames.new_id
from level_id_renames renames
where logs.level_id = renames.old_id;

insert into public.user_progress (user_id, level_id, completed_at)
select progress.user_id, renames.new_id, progress.completed_at
from public.user_progress progress
join level_id_renames renames on progress.level_id = renames.old_id
on conflict (user_id, level_id) do update
set completed_at = least(public.user_progress.completed_at, excluded.completed_at);

delete from public.user_progress progress
using level_id_renames renames
where progress.level_id = renames.old_id;

update public.user_progress_state state
set
  last_played_level_id = renames.new_id,
  updated_at = timezone('utc', now())
from level_id_renames renames
where state.last_played_level_id = renames.old_id;
