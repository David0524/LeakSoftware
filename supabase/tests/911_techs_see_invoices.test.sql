-- Techs see invoices, off by default (owner, 2026-12-21; 20261022006800_techs_see_invoices.sql).
begin;
set search_path = public, extensions;
select no_plan();

create temp table ids as
  select (f ->> 'company')::uuid as c, (f ->> 'tech')::uuid as tech, (f ->> 'owner')::uuid as owner,
         (f ->> 'job')::uuid as job
  from (select tests.make_company('a') as f) s;
grant select on ids to authenticated, service_role;
update company set settings = settings - 'techs_see_invoices'
  || '{"techs_see_all_jobs": true}'::jsonb where id = (select c from ids);

-- A sent invoice with a payment and a receipt, and a quote's deposit.
create temp table t (name text primary key, id uuid);
grant all on t to authenticated;
insert into t select 'invoice', id from invoice where company_id = (select c from ids) limit 1;
insert into t select 'quote', id from quote where company_id = (select c from ids) limit 1;
delete from t where id is null;
select tests.authenticate_as((select owner from ids));
select send_invoice((select id from t where name = 'invoice'));
reset role;
insert into payment (company_id, invoice_id, amount_cents, method, status, paid_at)
  select c, (select id from t where name = 'invoice'), 5000, 'cash', 'succeeded', now() from ids;
insert into payment (company_id, quote_id, amount_cents, method, status, paid_at)
  select c, (select id from t where name = 'quote'), 7000, 'card', 'succeeded', now() from ids;
insert into message (company_id, job_id, channel, recipient, template, status)
  select c, job, 'email', 'a@b.test', x, 'sent' from ids, unnest(array['invoice', 'receipt', 'report']) x;
select app.record_activity(c, 'receipt_sent', job, null, gen_random_uuid(), owner, 'Pat', 5000) from ids;

select is((select count(*) from t), 2::bigint, 'the fixture has an invoice and a quote');

-- Off (the setting absent).
select tests.authenticate_as((select tech from ids));
select is((select count(*) from invoice), 0::bigint, 'off: a tech sees no invoices');
select is((select count(*) from invoice_line_item), 0::bigint, 'or their lines');
select is((select count(*) from payment where invoice_id is not null), 0::bigint, 'or payments on them');
select ok((select count(*) from payment where quote_id is not null) > 0, 'a quote''s deposit stays');
select is((select count(*) from share_link where invoice_id is not null), 0::bigint, 'or their links');
select is((select count(*) from message where template in ('invoice', 'receipt')), 0::bigint,
  'or messages that sent them');
select ok(exists (select 1 from message where template = 'report'), 'other messages stay');
select is((select count(*) from activity where kind = 'receipt_sent'), 0::bigint, 'receipts leave Activity');
select is((select array_agg(distinct amount_cents) from activity where kind = 'payment_received'),
  array[7000], 'only the deposit shows as a payment');
select ok(exists (select 1 from job), 'jobs stay');
select throws_ok($$ select create_invoice((select job from ids)) $$, '42501',
  'Your shop has invoices turned off for techs.', 'a tech can''t make one');
select throws_ok($$ select record_invoice_payment((select id from t where name = 'invoice'), 100) $$, '42501',
  'Your shop has invoices turned off for techs.', 'or take a payment');
select throws_ok($$ select invoice_mail_details((select id from t where name = 'invoice')) $$, '42501', null,
  'or read one through a function');
select ok(sync_scope() like '%:no-invoices', 'their phone starts its sync over');
select throws_ok($$ insert into invoice (company_id, job_id) select c, job from ids $$, '42501', null,
  'or insert one from a phone');
reset role;

-- Only the owner turns it on.
insert into membership (company_id, user_id, role)
  select c, tests.create_user('admin-911@test.local'), 'admin' from ids;
select tests.authenticate_as((select user_id from membership
  where company_id = (select c from ids) and role = 'admin' limit 1));
select ok((select count(*) from invoice) > 0, 'an admin sees invoices with it off');
select ok(sync_scope() not like '%no-invoices%', 'and their phone is left alone');
select throws_ok($$ update company set settings = settings || '{"techs_see_invoices": true}'
  where id = (select c from ids) $$, '42501', 'Only the shop owner can do this', 'an admin can''t turn it on');
reset role;
select tests.authenticate_as((select owner from ids));
select ok((select count(*) from invoice) > 0, 'the owner sees invoices with it off');
update company set settings = settings || '{"techs_see_invoices": true}' where id = (select c from ids);
reset role;

select tests.authenticate_as((select tech from ids));
select ok((select count(*) from invoice) > 0, 'on: a tech sees invoices');
select ok(sync_scope() not like '%no-invoices%', 'their phone starts over again');
select lives_ok($$ select record_invoice_payment((select id from t where name = 'invoice'), 100) $$,
  'and can take a payment');
reset role;
-- Anything but true is off.
update company set settings = settings || '{"techs_see_invoices": "true"}' where id = (select c from ids);
select tests.authenticate_as((select tech from ids));
select is((select count(*) from invoice), 0::bigint, 'only true turns it on');
reset role;

select * from finish();
rollback;
