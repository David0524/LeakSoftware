-- A shop that disconnects Sundeck Pro in Stripe (2026-12-03): the webhook forgets the account.
-- Only the server can.
begin;
set search_path = public, extensions;
select no_plan();

create temp table fx as select tests.make_company('a') as a;
create temp view ids as select (a ->> 'company')::uuid as company_a, (a ->> 'owner')::uuid as owner_a
  from fx;
grant select on fx, ids to authenticated, anon, service_role;

select lives_ok($$ select stripe_save_account((select company_a from ids), 'acct_gone', true, true, true) $$,
  'the shop has a connected account');

select tests.authenticate_as((select owner_a from ids));
select throws_ok($$ select stripe_forget_account('acct_gone') $$, '42501', null,
  'an owner can''t call it');
reset role;

set local role service_role;
select is(stripe_forget_account('acct_gone'), true, 'the server forgets the account');
select is(stripe_forget_account('acct_gone'), false, 'again is a no-op');
reset role;
select is((select count(*)::int from stripe_account where company_id = (select company_a from ids)), 0,
  'the shop has no Stripe account now');

select * from finish();
rollback;
