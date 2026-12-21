-- More invoice days (owner, 2026-12-21: "Change the invoice day settings to 1st, 1st weekday, last
-- day, last weekday, last friday, etc"; docs/DECISIONS.md).
--
-- company.settings.invoice_day and service_plan.invoice_day keep 1 to 28 and gain named days:
--   101 First Weekday   102 First Monday   103 First Friday    (of the next month, like 1 to 28)
--   201 Last Day        202 Last Weekday   203 Last Friday     (of the month being billed)
-- A weekday is Monday to Friday. The codes and their names are also in
-- packages/core/src/monthly-billing.ts and the iPhone app's MonthlyBilling.swift.
--
-- A last-of-the-month day bills a month that isn't over, so the daily run now looks at this
-- month too, and priced visits done after the invoice went out go on the next month's invoice, as
-- late chemicals and charges already do.

alter table public.service_plan drop constraint service_plan_invoice_day_check;
alter table public.service_plan add constraint service_plan_invoice_day_check
  check (invoice_day is null or invoice_day between 1 and 28
         or invoice_day in (101, 102, 103, 201, 202, 203));

/** The shop's invoice day (Settings › Payments): 1 to 28 or a named day, else the 1st. */
create or replace function app.shop_invoice_day(target_company uuid) returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  select case when c.settings ->> 'invoice_day' ~ '^\d{1,3}$'
                   and ((c.settings ->> 'invoice_day')::int between 1 and 28
                        or (c.settings ->> 'invoice_day')::int in (101, 102, 103, 201, 202, 203))
              then (c.settings ->> 'invoice_day')::int else 1 end
  from public.company c where c.id = target_company
$$;

/** The date a month's invoice is drafted on, for an invoice day. */
create function app.invoice_day_date(day integer, month date) returns date
language sql immutable as $$
  select case day
    when 101 then f.d + case extract(isodow from f.d)::int when 6 then 2 when 7 then 1 else 0 end
    when 102 then f.d + (8 - extract(isodow from f.d)::int) % 7
    when 103 then f.d + (12 - extract(isodow from f.d)::int) % 7
    when 201 then f.d - 1
    when 202 then f.d - case extract(isodow from f.d - 1)::int when 6 then 2 when 7 then 3 else 1 end
    when 203 then f.d - 1 - (extract(isodow from f.d - 1)::int + 2) % 7
    else f.d + day - 1 end
  from (select (date_trunc('month', month) + interval '1 month')::date as d) f
$$;

/** The day a customer's invoice for a month is drafted: the earliest of their live plans' days. */
create or replace function app.customer_bill_date(target_company uuid, target_customer uuid,
                                                  month date) returns date
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(
    min(app.invoice_day_date(coalesce(sp.invoice_day, app.shop_invoice_day(target_company)), month)),
    app.invoice_day_date(app.shop_invoice_day(target_company), month))
  from public.service_plan sp
  where sp.company_id = target_company and sp.customer_id = target_customer
    and sp.deleted_at is null
$$;
-- Days no longer sort by their number, so a customer has a date, not a day.
drop function app.customer_invoice_day(uuid, uuid);

-- As 20261012004800_plan_schedule_and_monthly_price.sql, plus last month's visits done after a
-- last-of-the-month invoice went out.
create or replace function app.unbilled_visits(target_company uuid, month date default null)
returns setof public.job
language sql stable set search_path = public, app, pg_temp as $$
  select j.* from public.job j join public.company c on c.id = j.company_id
  where j.company_id = target_company and j.type = 'maintenance' and j.deleted_at is null
    and j.status in ('done', 'invoiced') and j.billed_invoice_id is null
    and (coalesce(j.fee_cents, 0) + app.visit_cleaning_cents(j.id) > 0
         or (j.service_plan_id is not null
             and app.plan_month_cents(j.service_plan_id, app.visit_month(j, c.timezone)) > 0))
    and j.bill_to_customer_id is not null
    and (month is null or app.visit_month(j, c.timezone) = date_trunc('month', month)::date
         or (app.visit_month(j, c.timezone) = (date_trunc('month', month) - interval '1 month')::date
             and app.customer_bill_date(target_company, j.bill_to_customer_id,
                                        app.visit_month(j, c.timezone))
                 < date_trunc('month', month)::date
             and exists (select 1 from public.invoice i
                         where i.company_id = target_company
                           and i.customer_id = j.bill_to_customer_id
                           and i.period_month = app.visit_month(j, c.timezone)
                           and i.status not in ('draft', 'void') and i.deleted_at is null)))
    and not exists (select 1 from public.invoice i where i.job_id = j.id and i.period_month is null
                    and i.status <> 'void' and i.deleted_at is null)
$$;

-- As 20261022003900_monthly_billing.sql, with last month's late visits.
create or replace function app.bill_maintenance_month(target_company uuid, month date, as_of date default null)
returns integer
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  tz text;
  m date := date_trunc('month', month)::date;
  before date := (date_trunc('month', month) - interval '1 month')::date;
  cust record;
  inv public.invoice;
  anchor uuid;
  touched integer := 0;
  next_sort integer;
  visits uuid[];
  chems uuid[];
  charges uuid[];
begin
  select timezone into tz from public.company where id = target_company;
  for cust in
    select u.customer_id from (
      select bill_to_customer_id as customer_id from app.unbilled_visits(target_company, m)
      union
      select customer_id from app.unbilled_chemicals(target_company, m)
      union
      select customer_id from app.unbilled_charges(target_company, m)
    ) u
    where as_of is null or app.customer_bill_date(target_company, u.customer_id, m) <= as_of
  loop
    visits := array(select j.id from app.unbilled_visits(target_company, m) j
                    where j.bill_to_customer_id = cust.customer_id);
    chems := array(select c.addition_id from app.unbilled_chemicals(target_company, m) c
                   where c.customer_id = cust.customer_id);
    charges := array(select c.charge_id from app.unbilled_charges(target_company, m) c
                     where c.customer_id = cust.customer_id);
    inv := null;
    select * into inv from public.invoice
    where company_id = target_company and customer_id = cust.customer_id and period_month = m
      and status <> 'void' and deleted_at is null;
    if inv.id is not null and inv.status <> 'draft' then
      continue;
    end if;

    -- The month's last visit carries the invoice (a visit with chemicals or charges counts too).
    select v.id into anchor from (
      select j.id, j.scheduled_start, j.completed_at, j.plan_date
      from public.job j where j.id = any (visits)
         or j.id in (select a.job_id from public.chemical_addition a where a.id = any (chems))
         or j.id in (select x.job_id from public.visit_charge x where x.id = any (charges))
      union all
      select j.id, j.scheduled_start, j.completed_at, j.plan_date
      from public.job j where inv.id is not null and j.billed_invoice_id = inv.id
    ) v
    order by v.plan_date desc nulls last, coalesce(v.scheduled_start, v.completed_at) desc nulls last,
             v.id desc
    limit 1;

    if inv.id is null then
      insert into public.invoice (company_id, job_id, customer_id, period_month)
      values (target_company, anchor, cust.customer_id, m)
      returning * into inv;
    elsif inv.job_id <> anchor then
      update public.invoice set job_id = anchor where id = inv.id;
    end if;

    select coalesce(max(sort_order), 0) into next_sort
    from public.invoice_line_item where invoice_id = inv.id;

    -- The month's plan lines first.
    insert into public.invoice_line_item (company_id, invoice_id, description, unit_price_cents,
                                          taxable, sort_order, service_plan_id)
    select target_company, inv.id,
           'Pool service, ' || to_char(m, 'FMMonth')
             || case when count(*) over () > 1 then ', ' || pr.address_line1 else '' end,
           sp.price_cents, false,
           next_sort + row_number() over (order by pr.address_line1, sp.id), sp.id
    from public.service_plan sp join public.property pr on pr.id = sp.property_id
    where sp.id in (select j.service_plan_id from public.job j
                    where j.id = any (visits) and app.visit_month(j, tz) = m)
      and app.plan_month_cents(sp.id, m) > 0;

    -- A plan whose only visits last month came after that month's invoice went out (a last-of-
    -- the-month invoice day): last month's price goes on this invoice, once. No plan on the
    -- line, so it never counts as this month's.
    select coalesce(max(sort_order), 0) into next_sort
    from public.invoice_line_item where invoice_id = inv.id;
    insert into public.invoice_line_item (company_id, invoice_id, description, unit_price_cents,
                                          taxable, sort_order)
    select target_company, inv.id,
           'Pool service, ' || to_char(before, 'FMMonth')
             || case when count(*) over () > 1 then ', ' || pr.address_line1 else '' end,
           sp.price_cents, false,
           next_sort + row_number() over (order by pr.address_line1, sp.id)
    from public.service_plan sp join public.property pr on pr.id = sp.property_id
    where sp.id in (select j.service_plan_id from public.job j
                    where j.id = any (visits) and app.visit_month(j, tz) = before)
      and app.plan_month_cents(sp.id, before) > 0
      and not exists (select 1 from public.job j
                      where j.service_plan_id = sp.id and j.deleted_at is null
                        and j.billed_invoice_id is not null and app.visit_month(j, tz) = before);

    select coalesce(max(sort_order), 0) into next_sort
    from public.invoice_line_item where invoice_id = inv.id;
    insert into public.invoice_line_item (company_id, invoice_id, description, unit_price_cents,
                                          taxable, sort_order)
    select target_company, inv.id, l.label || ', ' || to_char(l.day, 'Mon FMDD'), l.cents, false,
           next_sort + row_number() over (order by l.day, l.started, l.job_id, l.line_order)
    from (
      select coalesce(j.plan_date,
               (coalesce(j.scheduled_start, j.completed_at, j.created_at) at time zone tz)::date) as day,
             j.scheduled_start as started, j.id as job_id, 'Pool service' as label,
             j.fee_cents as cents, 0 as line_order
      from public.job j
      where j.id = any (visits) and coalesce(j.fee_cents, 0) > 0
      union all
      select coalesce(j.plan_date,
               (coalesce(j.scheduled_start, j.completed_at, j.created_at) at time zone tz)::date),
             j.scheduled_start, j.id, x.label, x.price_cents, x.sort_order
      from public.job j
      join public.job_component x on x.job_id = j.id and x.plan_cleaning_id is not null
        and x.deleted_at is null and x.price_cents > 0
      where j.id = any (visits)
    ) l;

    update public.job set billed_invoice_id = inv.id where id = any (visits);
    update public.chemical_addition set billed_invoice_id = inv.id where id = any (chems);
    perform app.sync_chemical_lines(inv.id);
    -- The charges, a line each (app.sync_charge_lines, through their trigger).
    update public.visit_charge set billed_invoice_id = inv.id where id = any (charges);
    perform app.sync_charge_lines(inv.id);
    touched := touched + 1;
  end loop;
  return touched;
end
$$;

-- The daily run: last month and this one, for each customer whose invoice day has come.
create or replace function public.bill_maintenance_due(at timestamptz default now())
returns integer
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  c record;
  today date;
  total integer := 0;
begin
  for c in select id, timezone from public.company loop
    today := (at at time zone c.timezone)::date;
    total := total + app.bill_maintenance_month(
      c.id, (date_trunc('month', today) - interval '1 month')::date, today);
    total := total + app.bill_maintenance_month(c.id, date_trunc('month', today)::date, today);
  end loop;
  return total;
end
$$;

-- As 20261022004000_auto_send_invoices.sql, for this month's drafts too (a last-of-the-month day).
create or replace function public.monthly_invoices_to_send(at timestamptz default now())
returns table (invoice_id uuid, company_id uuid, customer_id uuid, job_id uuid, customer text,
               email text, phone text)
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  return query
  with due as (
    select i.id
    from public.invoice i
    join public.company c on c.id = i.company_id
    where i.status = 'draft' and i.deleted_at is null and i.period_month is not null
      and i.auto_send_tried_at is null
      and app.auto_send_from(c.id) is not null
      and i.period_month
          between (date_trunc('month', (at at time zone c.timezone)::date) - interval '1 month')::date
              and (at at time zone c.timezone)::date
      and app.customer_bill_date(c.id, i.customer_id, i.period_month)
          between app.auto_send_from(c.id) and (at at time zone c.timezone)::date
    for update of i skip locked
  ),
  marked as (
    update public.invoice i set auto_send_tried_at = now()
    from due where i.id = due.id
    returning i.id, i.company_id, i.customer_id, i.job_id
  )
  select m.id, m.company_id, m.customer_id, m.job_id, cu.name, cu.email, cu.phone
  from marked m join public.customer cu on cu.id = m.customer_id;
end
$$;

revoke all on function app.invoice_day_date(integer, date) from public;
