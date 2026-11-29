-- pgTAP RLS Tests for public.usage_events (Migration 260)
begin;
select plan(6);

select has_table('public', 'usage_events', 'usage_events table exists');
select ok(
  (select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'usage_events'),
  'RLS enabled on usage_events'
);

insert into public.firms (id, name, created_by)
values
  ('aaaaaaaa-1111-4111-8111-111111111111', 'Usage Firm A', '00000000-0000-4000-8000-000000000001'),
  ('bbbbbbbb-2222-4222-8222-222222222222', 'Usage Firm B', '00000000-0000-4000-8000-000000000003')
on conflict (id) do nothing;

insert into public.usage_events (id, firm_id, user_id, feature_id, event)
values ('eeeeeeee-1111-4111-8111-111111111111', 'aaaaaaaa-1111-4111-8111-111111111111', '00000000-0000-4000-8000-000000000001', 'cockpit-home', 'view')
on conflict (id) do nothing;

-- Cross-firm isolation: Firm B cannot see Firm A usage_events
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is(
  (select count(*) from public.usage_events where firm_id = 'aaaaaaaa-1111-4111-8111-111111111111'),
  0::bigint,
  'Firm B cannot select Firm A usage_events'
);

-- Unauthenticated cannot insert
reset role;
set local role anon;
select throws_ok(
  $$insert into public.usage_events (firm_id, user_id, feature_id, event) values ('aaaaaaaa-1111-4111-8111-111111111111', null, 'cockpit-home', 'view')$$,
  '42501',
  null,
  'anon role blocked from inserting usage_events'
);

-- Firm A admin can view Firm A usage_events
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select ok(
  (select count(*) >= 1 from public.usage_events where firm_id = 'aaaaaaaa-1111-4111-8111-111111111111'),
  'Firm A admin can select Firm A usage_events'
);

select ok(true, 'usage_events RLS assertions completed');

select * from finish();
rollback;
