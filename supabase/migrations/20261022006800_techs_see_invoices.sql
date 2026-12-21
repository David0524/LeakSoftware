-- Techs see invoices (owner, 2026-12-21: "Create a toggle to let tech's see invoices/not. Leave
-- off by default"). docs/DECISIONS.md 2026-12-21; packages/core seesInvoices().
--
--   company.settings.techs_see_invoices  Off unless true, for every shop. The owner sets it on
--                                        Settings › Team, What techs can do.
--
-- Off, a tech can't read invoices, their lines, payments on them, their links, or the messages
-- and Activity that carry them; can't make, send or take a payment on one; and their phone starts
-- its sync over (sync_scope changes), which drops the invoices it had. Quotes and their deposits
-- are not affected. Owners and admins always see invoices.

-- The shops where the signed-in person sees invoices: once per query, like app.manager_companies().
create function app.invoice_companies() returns uuid[]
language sql stable security definer set search_path = public, pg_temp as $$
  select case when app.two_step_ok() then
    (select coalesce(array_agg(m.company_id), '{}')
     from public.membership m join public.company c on c.id = m.company_id
     where m.user_id = auth.uid() and m.status = 'active' and m.deleted_at is null
       and (m.role in ('owner', 'admin') or c.settings -> 'techs_see_invoices' = 'true'::jsonb))
  else '{}'::uuid[] end || app.support_companies()
$$;
revoke all on function app.invoice_companies() from public;
grant execute on function app.invoice_companies() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Rows: restrictive rules AND-ed with the member and job rules
-- ---------------------------------------------------------------------------

create policy invoice_allowed on public.invoice as restrictive for all to authenticated
  using (company_id = any ((select app.invoice_companies())::uuid[]))
  with check (company_id = any ((select app.invoice_companies())::uuid[]));

create policy invoice_line_item_allowed on public.invoice_line_item as restrictive for all
  to authenticated
  using (company_id = any ((select app.invoice_companies())::uuid[]))
  with check (company_id = any ((select app.invoice_companies())::uuid[]));

-- A deposit on a quote (no invoice) stays with the quote.
create policy payment_invoice_allowed on public.payment as restrictive for all to authenticated
  using (invoice_id is null or company_id = any ((select app.invoice_companies())::uuid[]))
  with check (invoice_id is null or company_id = any ((select app.invoice_companies())::uuid[]));

create policy share_link_invoice_allowed on public.share_link as restrictive for all
  to authenticated
  using (invoice_id is null or company_id = any ((select app.invoice_companies())::uuid[]))
  with check (invoice_id is null or company_id = any ((select app.invoice_companies())::uuid[]));

create policy message_invoice_allowed on public.message as restrictive for all to authenticated
  using ((invoice_id is null and coalesce(template, '') not in ('invoice', 'receipt'))
         or company_id = any ((select app.invoice_companies())::uuid[]))
  with check ((invoice_id is null and coalesce(template, '') not in ('invoice', 'receipt'))
              or company_id = any ((select app.invoice_companies())::uuid[]));

-- Activity: a payment on an invoice, and receipts. A quote's deposit stays (the payment has no
-- invoice); the check is a function so it reads the payment whatever the reader may see.
create function app.is_deposit(target_payment uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.payment
                 where id = target_payment and invoice_id is null)
$$;
revoke all on function app.is_deposit(uuid) from public;
grant execute on function app.is_deposit(uuid) to authenticated;

create policy activity_invoice_allowed on public.activity as restrictive for all to authenticated
  using (kind not in ('payment_received', 'receipt_sent')
         or company_id = any ((select app.invoice_companies())::uuid[])
         or (kind = 'payment_received' and app.is_deposit(subject_id)));

select app.speed_up_policies();

-- ---------------------------------------------------------------------------
-- Functions that make, send, or change an invoice
-- ---------------------------------------------------------------------------

/** Raises for a member of the shop who doesn't see its invoices; outsiders are refused elsewhere. */
create function app.require_invoices(target_company uuid) returns void
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  if target_company is not null and app.is_member(target_company)
     and not (target_company = any (app.invoice_companies())) then
    raise exception 'Your shop has invoices turned off for techs.'
      using errcode = 'insufficient_privilege';
  end if;
end
$$;
revoke all on function app.require_invoices(uuid) from public;

-- As 20261012002800_visibility_functions.sql: send, void, record a payment, receipts and mail
-- details all pass through here with 'invoice'.
create or replace function app.require_visible_record(kind text, target uuid) returns void
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  j uuid;
begin
  case kind
    when 'job' then j := target;
    when 'report' then select job_id into j from public.report where id = target;
    when 'quote' then select job_id into j from public.quote where id = target;
    when 'invoice' then
      select job_id into j from public.invoice where id = target;
      perform app.require_invoices((select company_id from public.invoice where id = target));
  end case;
  if j is not null then
    perform app.require_visible_job(j);
  end if;
end
$$;

create or replace function public.create_invoice(target_job uuid) returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.require_visible_record('job', target_job);
  perform app.require_invoices((select company_id from public.job where id = target_job));
  return app.create_invoice_unchecked(target_job);
end
$$;

-- ---------------------------------------------------------------------------
-- The setting: the owner's, like the other things techs can do
-- ---------------------------------------------------------------------------

create or replace function app.guard_security_settings() returns trigger
language plpgsql as $$
begin
  if auth.uid() is null or coalesce(current_setting('role', true), '') <> 'authenticated' then
    return new;
  end if;
  if ((new.settings -> 'techs_see_all_jobs') is distinct from (old.settings -> 'techs_see_all_jobs')
      or (new.settings -> 'techs_make_jobs') is distinct from (old.settings -> 'techs_make_jobs')
      or (new.settings -> 'techs_see_invoices') is distinct from (old.settings -> 'techs_see_invoices'))
     and not app.is_owner(old.id) then
    raise exception 'Only the shop owner can do this' using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$$;

-- As 20261022005000_contact_customers.sql, plus ":no-invoices" for a tech who does not see them.
-- Every tech phone held invoices until now, so each starts over once; owners and admins do not.
create or replace function public.sync_scope() returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(string_agg(
           m.company_id::text || ':' ||
           case when app.sees_all_jobs(m.company_id) then 'all'
                else 'own' || coalesce((select e.epoch from app.visibility_epoch e
                                        where e.company_id = m.company_id), 0)::text end ||
           case when m.role in ('owner', 'admin') or m.can_contact_customers then ''
                else ':no-contact' end ||
           case when m.role in ('owner', 'admin')
                     or c.settings -> 'techs_see_invoices' = 'true'::jsonb then ''
                else ':no-invoices' end,
           ',' order by m.company_id), '')
  from public.membership m join public.company c on c.id = m.company_id
  where m.user_id = auth.uid() and m.status = 'active' and m.deleted_at is null
$$;
