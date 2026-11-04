insert into public.levels (
  id,
  owner_user_id,
  title,
  definition,
  published
)
values (
  'campaign-w0-l1-first-contact',
  '11111111-1111-4111-8111-111111111111',
  'Legacy fixture',
  '{"id":"campaign-w0-l1-first-contact","title":"Legacy fixture"}'::jsonb,
  true
);

insert into public.level_attempts (
  id,
  user_id,
  session_id,
  level_id,
  level_title
)
values (
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '11111111-1111-4111-8111-111111111111',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'campaign-w0-l1-first-contact',
  'Legacy fixture'
);

insert into public.interaction_logs (
  user_id,
  attempt_id,
  session_id,
  level_id,
  event_type
)
values (
  '11111111-1111-4111-8111-111111111111',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'campaign-w0-l1-first-contact',
  'legacy_fixture'
);

insert into public.user_progress (user_id, level_id, completed_at)
values
  (
    '11111111-1111-4111-8111-111111111111',
    'campaign-w0-l1-first-contact',
    '2026-01-01T00:00:00Z'
  ),
  (
    '11111111-1111-4111-8111-111111111111',
    'campaign-w1-l1-first-contact',
    '2026-02-01T00:00:00Z'
  );

insert into public.user_progress_state (user_id, last_played_level_id)
values (
  '11111111-1111-4111-8111-111111111111',
  'campaign-w0-l1-first-contact'
);
