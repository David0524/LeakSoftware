-- Named invoice days (owner, 2026-12-21; 20261022006700_invoice_day_choices.sql).
begin;
set search_path = public, extensions;
select no_plan();

-- May 2027 starts on a Saturday; January 2027 ends on a Sunday; October 2027 starts on a Friday.
select results_eq($$
  select d, app.invoice_day_date(d, '2027-04-01') from unnest(array[1, 15, 101, 102, 103, 201, 202, 203]) d $$,
  $$ values (1, '2027-05-01'::date), (15, '2027-05-15'), (101, '2027-05-03'), (102, '2027-05-03'),
            (103, '2027-05-07'), (201, '2027-04-30'), (202, '2027-04-30'), (203, '2027-04-30') $$,
  'April: first days fall in May, last days in April');
select results_eq($$
  select d, app.invoice_day_date(d, '2027-01-20') from unnest(array[101, 102, 103, 201, 202, 203]) d $$,
  $$ values (101, '2027-02-01'::date), (102, '2027-02-01'), (103, '2027-02-05'),
            (201, '2027-01-31'), (202, '2027-01-29'), (203, '2027-01-29') $$,
  'a month ending on a Sunday: its last weekday is the Friday before');
select results_eq($$
  select d, app.invoice_day_date(d, '2027-09-01') from unnest(array[101, 102, 103, 201, 202, 203]) d $$,
  $$ values (101, '2027-10-01'::date), (102, '2027-10-04'), (103, '2027-10-01'),
            (201, '2027-09-30'), (202, '2027-09-30'), (203, '2027-09-24') $$,
  'a month ending on a Thursday: its last Friday is the week before');
-- Every month for ten years: the named days are what they say.
select is((select count(*) from generate_series('2026-01-01'::date, '2035-12-01', '1 month') g(m),
    lateral (select (m + interval '1 month')::date as nxt, app.invoice_day_date(101, m::date) as a,
                    app.invoice_day_date(102, m::date) as b, app.invoice_day_date(103, m::date) as c,
                    app.invoice_day_date(201, m::date) as x, app.invoice_day_date(202, m::date) as y,
                    app.invoice_day_date(203, m::date) as z) v
  where extract(isodow from a) > 5 or a - nxt not between 0 and 2
     or extract(isodow from b) <> 1 or b - nxt not between 0 and 6
     or extract(isodow from c) <> 5 or c - nxt not between 0 and 6
     or x <> nxt - 1 or extract(isodow from y) > 5 or nxt - y not between 1 and 3
     or extract(isodow from z) <> 5 or nxt - z not between 1 and 7), 0::bigint,
  'for ten years of months');

create temp table ids as
  select (f ->> 'company')::uuid as c, (f ->> 'customer')::uuid as cust,
         (f ->> 'property')::uuid as prop, (f ->> 'tech')::uuid as tech, (f ->> 'owner')::uuid as owner
  from (select tests.make_company('a') as f) s;
grant select on ids to authenticated, service_role;
update service_plan set deleted_at = now() where company_id = (select c from ids);
update company set timezone = 'America/New_York',
  settings = settings || '{"invoice_day": 203, "send_monthly_invoices": true,
                           "send_monthly_invoices_from": "2027-01-01"}'
where id = (select c from ids);
select is(app.shop_invoice_day((select c from ids)), 203, 'a shop picks the last Friday');
update company set settings = settings || '{"invoice_day": 204}' where id = (select c from ids);
select is(app.shop_invoice_day((select c from ids)), 1, 'an unknown day is the 1st');
update company set settings = settings || '{"invoice_day": 203}' where id = (select c from ids);

create temp table p as select gen_random_uuid() as a, gen_random_uuid() as b;
insert into service_plan (id, company_id, customer_id, property_id, starts_on, interval_weeks,
                          price_cents)
  select a, c, cust, prop, '2030-01-01'::date, 1, 18000 from ids, p
  union all select b, c, cust, prop, '2030-01-01'::date, 1, 7000 from ids, p;
select throws_ok($$ update service_plan set invoice_day = 204 $$, '23514', null, 'only the named days');
select is(app.customer_bill_date((select c from ids), (select cust from ids), '2027-03-01'),
  '2027-03-26'::date, 'March bills on its own last Friday');
update service_plan set invoice_day = 15 where id = (select a from p);
select is(app.customer_bill_date((select c from ids), (select cust from ids), '2027-03-01'),
  '2027-03-26'::date, 'the earliest date wins, not the smallest number');
update service_plan set invoice_day = null where id = (select a from p);

create function pg_temp.visit(plan uuid, d date, fee integer) returns uuid language plpgsql as $$
declare j uuid;
begin
  insert into job (company_id, property_id, bill_to_customer_id, type, status, plan_date,
                   assigned_user_id, service_plan_id, fee_cents)
  select c, prop, cust, 'maintenance', 'in_progress', d, tech, plan, fee from ids returning id into j;
  update job set status = 'done', completed_at = (d + time '15:00') at time zone 'America/New_York'
  where id = j;
  return j;
end
$$;
create function pg_temp.inv(m date) returns uuid language sql as $$
  select id from invoice where customer_id = (select cust from ids) and period_month = m
    and status <> 'void' and deleted_at is null
$$;
create function pg_temp.lines(m date) returns text[] language sql as $$
  select array_agg(description || ' ' || unit_price_cents order by sort_order)
  from invoice_line_item where invoice_id = pg_temp.inv(m) and deleted_at is null
$$;

select pg_temp.visit((select a from p), '2027-03-10', null);
select bill_maintenance_due('2027-03-25 16:00Z');
select is(pg_temp.inv('2027-03-01'), null, 'the day before, nothing is drafted');
select bill_maintenance_due('2027-03-26 16:00Z');
select is(pg_temp.lines('2027-03-01'), array['Pool service, March 18000'],
  'on the last Friday, March is drafted in March');
select is((select count(*) from monthly_invoices_to_send('2027-03-26 16:00Z')
           where customer_id = (select cust from ids)), 1::bigint, 'and goes out that day');
select tests.authenticate_as((select owner from ids));
select send_invoice((select id from invoice where period_month = '2027-03-01'));
reset role;

-- Done after March went out: a one-time visit with a price, the first plan's last visit (its
-- month is paid for), and the second plan's only March visits.
select pg_temp.visit(null, '2027-03-29', 9500);
select pg_temp.visit((select a from p), '2027-03-31', null);
select pg_temp.visit((select b from p), '2027-03-30', null);
select pg_temp.visit((select b from p), '2027-03-31', null);
select pg_temp.visit((select a from p), '2027-04-07', null);
select pg_temp.visit((select b from p), '2027-04-08', null);
select bill_maintenance_due('2027-04-29 16:00Z');
select is(pg_temp.inv('2027-04-01'), null, 'they wait for April''s last Friday');
select bill_maintenance_due('2027-04-30 16:00Z');
select set_eq($$ select unnest(pg_temp.lines('2027-04-01')) $$,
  $$ select 'Pool service, April, ' || address_line1 || ' 18000' from property where id = (select prop from ids)
     union all select 'Pool service, April, ' || address_line1 || ' 7000' from property where id = (select prop from ids)
     union all values ('Pool service, March 7000'), ('Pool service, Mar 29 9500') $$,
  'then go on April''s invoice, each month''s price once');
select is((select count(*) from invoice_line_item where invoice_id = pg_temp.inv('2027-04-01')
           and deleted_at is null), 4::bigint, 'and nothing twice');
select bill_maintenance_due('2027-04-30 17:00Z');
select is((select count(*) from invoice_line_item where invoice_id = pg_temp.inv('2027-04-01')
           and deleted_at is null), 4::bigint, 'running again adds nothing');

-- A shop on the 1st works as before.
update company set settings = settings || '{"invoice_day": 1}' where id = (select c from ids);
select pg_temp.visit((select a from p), '2027-05-05', null);
select bill_maintenance_due('2027-05-31 16:00Z');
select is(pg_temp.inv('2027-05-01'), null, 'on the 1st, May waits for June');
select bill_maintenance_due('2027-06-01 16:00Z');
select isnt(pg_temp.inv('2027-05-01'), null, 'and is drafted then');

select * from finish();
rollback;
