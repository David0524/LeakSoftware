-- Which Stripe account payments go to (2026-12-01): the account's email and name are saved, kept
-- when a later save leaves them out, and readable by the shop's owner, not by another shop.
begin;
set search_path = public, extensions;
select no_plan();

create temp table fx as select tests.make_company('a') as a, tests.make_company('b') as b;
create temp view ids as select
  (a ->> 'company')::uuid as company_a, (a ->> 'owner')::uuid as owner_a,
  (b ->> 'owner')::uuid as owner_b
  from fx;
grant select on fx, ids to authenticated, anon, service_role;

select lives_ok($$ select stripe_save_account((select company_a from ids), 'acct_a', true, true, true,
                                              'shop@a.test', 'Shop A') $$,
  'the server saves the account with its email and name');
select is((select email from stripe_account where company_id = (select company_a from ids)),
  'shop@a.test', 'email saved');

select lives_ok($$ select stripe_save_account(null, 'acct_a', true, false, true) $$,
  'account.updated without an email');
select is((select email || ' / ' || display_name || ' / ' || payouts_enabled::text from stripe_account
           where company_id = (select company_a from ids)),
  'shop@a.test / Shop A / false', 'keeps the email and name, updates the rest');

select lives_ok($$ select stripe_save_account((select company_a from ids), 'acct_a2', false, false, false) $$,
  'a different account replaces it');
select is((select coalesce(email, 'none') from stripe_account where company_id = (select company_a from ids)),
  'none', 'and the old account''s email goes with it');
select lives_ok($$ select stripe_save_account(null, 'acct_a2', true, true, true, 'new@a.test', 'Shop A') $$,
  'account.updated with the new email');

select tests.authenticate_as((select owner_a from ids));
select is((select email from stripe_account), 'new@a.test', 'the owner reads the email');
select throws_ok($$ select stripe_save_account(null, 'acct_a2', true, true, true, 'x@x.test', 'X') $$,
  '42501', null, 'owners can''t save it themselves');
reset role;

select tests.authenticate_as((select owner_b from ids));
select is((select count(*)::int from stripe_account where email = 'new@a.test'), 0,
  'another shop can''t see it');
reset role;

select * from finish();
rollback;
