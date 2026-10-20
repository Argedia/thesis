begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(30);

select has_table('public', 'user_progress', 'user_progress exists');
select has_table('public', 'user_progress_state', 'user_progress_state exists');

insert into public.levels (
  id,
  owner_user_id,
  title,
  definition,
  published
)
values
  (
    '_rls_public_fixture',
    '11111111-1111-4111-8111-111111111111',
    'Public fixture',
    '{}'::jsonb,
    true
  ),
  (
    '_rls_private_fixture',
    '11111111-1111-4111-8111-111111111111',
    'Private fixture',
    '{}'::jsonb,
    false
  );

insert into public.user_progress (user_id, level_id)
values ('22222222-2222-4222-8222-222222222222', '_rls_other_progress');

insert into public.level_attempts (
  user_id,
  session_id,
  level_id,
  level_title
)
values (
  '22222222-2222-4222-8222-222222222222',
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  '_rls_public_fixture',
  'Other user fixture'
);

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{}', true);

select results_eq(
  $$ select id from public.levels where id like '_rls_%' order by id $$,
  $$ values ('_rls_public_fixture'::text) $$,
  'requests without a session only see published levels'
);

select throws_ok(
  $$
    insert into public.levels (id, owner_user_id, title, definition)
    values (
      '_rls_anon_insert',
      '11111111-1111-4111-8111-111111111111',
      'Denied',
      '{}'::jsonb
    )
  $$,
  '42501'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '11111111-1111-4111-8111-111111111111',
  true
);
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","is_anonymous":true}',
  true
);

select throws_ok(
  $$
    insert into public.levels (id, owner_user_id, title, definition)
    values (
      '_rls_anonymous_auth_insert',
      '11111111-1111-4111-8111-111111111111',
      'Denied',
      '{}'::jsonb
    )
  $$,
  '42501'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '11111111-1111-4111-8111-111111111111',
  true
);
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","is_anonymous":false}',
  true
);

select lives_ok(
  $$
    insert into public.levels (id, owner_user_id, title, definition)
    values (
      '_rls_permanent_own',
      '11111111-1111-4111-8111-111111111111',
      'Owned',
      '{}'::jsonb
    )
  $$,
  'permanent users may publish their own level'
);

select throws_ok(
  $$
    insert into public.levels (id, owner_user_id, title, definition)
    values (
      '_rls_permanent_other',
      '22222222-2222-4222-8222-222222222222',
      'Denied',
      '{}'::jsonb
    )
  $$,
  '42501'
);

select results_eq(
  $$
    update public.levels
    set title = 'Updated by owner'
    where id = '_rls_permanent_own'
    returning id
  $$,
  $$ values ('_rls_permanent_own'::text) $$,
  'owners may update their level'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '22222222-2222-4222-8222-222222222222',
  true
);
select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","is_anonymous":false}',
  true
);

select results_eq(
  $$
    update public.levels
    set title = 'Unauthorized update'
    where id = '_rls_public_fixture'
    returning id
  $$,
  $$ select null::text where false $$,
  'users cannot update another owner level'
);

select results_eq(
  $$
    delete from public.levels
    where id = '_rls_public_fixture'
    returning id
  $$,
  $$ select null::text where false $$,
  'users cannot delete another owner level'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '11111111-1111-4111-8111-111111111111',
  true
);
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","is_anonymous":false}',
  true
);

select results_eq(
  $$
    delete from public.levels
    where id = '_rls_permanent_own'
    returning id
  $$,
  $$ values ('_rls_permanent_own'::text) $$,
  'owners may delete their level'
);

select lives_ok(
  $$
    insert into public.user_progress (user_id, level_id)
    values ('11111111-1111-4111-8111-111111111111', '_rls_own_progress')
  $$,
  'permanent users may insert their progress'
);

select throws_ok(
  $$
    insert into public.user_progress (user_id, level_id)
    values ('22222222-2222-4222-8222-222222222222', '_rls_wrong_progress')
  $$,
  '42501'
);

select lives_ok(
  $$
    insert into public.user_progress_state (user_id, last_played_level_id)
    values ('11111111-1111-4111-8111-111111111111', '_rls_public_fixture')
  $$,
  'permanent users may insert their progress state'
);

select results_eq(
  $$
    update public.user_progress
    set completed_at = timezone('utc', now())
    where level_id = '_rls_own_progress'
    returning level_id
  $$,
  $$ values ('_rls_own_progress'::text) $$,
  'permanent users may update their own progress'
);

select results_eq(
  $$
    update public.user_progress_state
    set last_played_level_id = '_rls_private_fixture'
    returning user_id
  $$,
  $$ values ('11111111-1111-4111-8111-111111111111'::uuid) $$,
  'permanent users may update their own progress state'
);

select throws_ok(
  $$
    delete from public.user_progress
    where level_id = '_rls_own_progress'
  $$,
  '42501'
);

select results_eq(
  $$ select level_id from public.user_progress order by level_id $$,
  $$ values ('_rls_own_progress'::text) $$,
  'permanent users only see their own progress'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '33333333-3333-4333-8333-333333333333',
  true
);
select set_config(
  'request.jwt.claims',
  '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated","is_anonymous":true}',
  true
);

select throws_ok(
  $$
    insert into public.user_progress (user_id, level_id)
    values ('33333333-3333-4333-8333-333333333333', '_rls_anonymous_progress')
  $$,
  '42501'
);

select throws_ok(
  $$
    insert into public.user_progress_state (user_id, last_played_level_id)
    values ('33333333-3333-4333-8333-333333333333', '_rls_public_fixture')
  $$,
  '42501'
);

select lives_ok(
  $$
    insert into public.level_attempts (
      user_id,
      session_id,
      level_id,
      level_title
    )
    values (
      '33333333-3333-4333-8333-333333333333',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      '_rls_public_fixture',
      'Public fixture'
    )
  $$,
  'anonymous Auth users may write their own attempt analytics'
);

select results_eq(
  $$
    update public.level_attempts
    set outcome = 'success'
    where user_id = '33333333-3333-4333-8333-333333333333'
    returning outcome
  $$,
  $$ values ('success'::text) $$,
  'anonymous Auth users may update their own attempt analytics'
);

select results_eq(
  $$
    update public.level_attempts
    set outcome = 'tampered'
    where user_id = '22222222-2222-4222-8222-222222222222'
    returning outcome
  $$,
  $$ select null::text where false $$,
  'anonymous Auth users cannot update another user attempt'
);

select throws_ok(
  $$
    insert into public.level_attempts (
      user_id,
      session_id,
      level_id,
      level_title
    )
    values (
      '22222222-2222-4222-8222-222222222222',
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      '_rls_public_fixture',
      'Public fixture'
    )
  $$,
  '42501'
);

select lives_ok(
  $$
    insert into public.interaction_logs (
      user_id,
      session_id,
      level_id,
      event_type
    )
    values (
      '33333333-3333-4333-8333-333333333333',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      '_rls_public_fixture',
      'test_event'
    )
  $$,
  'anonymous Auth users may write their own interaction analytics'
);

select throws_ok(
  $$
    insert into public.interaction_logs (
      user_id,
      session_id,
      level_id,
      event_type
    )
    values (
      '22222222-2222-4222-8222-222222222222',
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      '_rls_public_fixture',
      'denied_event'
    )
  $$,
  '42501'
);

select is(
  (select count(*) from public.level_attempts),
  1::bigint,
  'authenticated users only read their own attempts'
);

select is(
  (select count(*) from public.interaction_logs),
  1::bigint,
  'authenticated users only read their own logs'
);

reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{}', true);

select throws_ok(
  $$
    insert into public.level_attempts (
      user_id,
      session_id,
      level_id,
      level_title
    )
    values (
      '33333333-3333-4333-8333-333333333333',
      'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      '_rls_public_fixture',
      'Denied'
    )
  $$,
  '42501'
);

select throws_ok(
  $$ select * from public.level_public_stats $$,
  '42501'
);

select * from finish();
rollback;
