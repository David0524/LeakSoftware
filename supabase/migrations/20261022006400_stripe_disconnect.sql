-- Shops connect the Stripe account they already have (owner, 2026-12-03: a shop that already
-- used Stripe got a second account with the same name, and couldn't find its payments). When a
-- shop disconnects Sundeck Pro from that account in Stripe, the account.application.deauthorized
-- webhook forgets it, so Settings › Payments offers to connect again instead of pointing at an
-- account the platform can no longer reach. Payments already recorded keep their history; saved
-- cards on the account stop working through autopay's own account check. Server only.

create function public.stripe_forget_account(account_id text) returns boolean
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  delete from public.stripe_account where stripe_account_id = account_id;
  return found;
end
$$;
revoke all on function public.stripe_forget_account(text) from public, anon, authenticated;
grant execute on function public.stripe_forget_account(text) to service_role;
