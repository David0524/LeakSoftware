-- Which Stripe account a shop's payments go to (owner, 2026-12-01). Set Up Payments makes a new
-- Stripe account for the shop, so a shop that already had one ends up with two, often under
-- different emails, and can't find Sundeck Pro's payments in the one it signs in to. Settings ›
-- Payments and Deposits now shows the account's name and email, read from Stripe after onboarding
-- and with each account.updated.

alter table public.stripe_account
  add column email text,
  add column display_name text;

drop function public.stripe_save_account(uuid, text, boolean, boolean, boolean);

-- Email and name are kept when not given (null), so older callers don't wipe them.
create function public.stripe_save_account(
  target_company uuid, account_id text, charges boolean, payouts boolean, submitted boolean,
  account_email text default null, account_name text default null)
returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if target_company is null then
    update public.stripe_account
    set charges_enabled = charges, payouts_enabled = payouts, details_submitted = submitted,
        email = coalesce(account_email, email), display_name = coalesce(account_name, display_name),
        updated_at = now()
    where stripe_account_id = account_id;
  else
    insert into public.stripe_account (company_id, stripe_account_id, charges_enabled,
                                       payouts_enabled, details_submitted, email, display_name)
    values (target_company, account_id, charges, payouts, submitted, account_email, account_name)
    on conflict (company_id) do update
    set stripe_account_id = excluded.stripe_account_id, charges_enabled = excluded.charges_enabled,
        payouts_enabled = excluded.payouts_enabled, details_submitted = excluded.details_submitted,
        email = case when stripe_account.stripe_account_id = excluded.stripe_account_id
                     then coalesce(excluded.email, stripe_account.email) else excluded.email end,
        display_name = case when stripe_account.stripe_account_id = excluded.stripe_account_id
                            then coalesce(excluded.display_name, stripe_account.display_name)
                            else excluded.display_name end,
        updated_at = now();
  end if;
end
$$;

revoke all on function public.stripe_save_account(uuid, text, boolean, boolean, boolean, text, text)
  from public, anon, authenticated;
grant execute on function public.stripe_save_account(uuid, text, boolean, boolean, boolean, text, text)
  to service_role;
