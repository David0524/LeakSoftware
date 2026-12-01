import { payOverTimeOn, payOverTimeStatus } from "@leakbook/core";
import { jsonError } from "@/server/bearer";
import { managerCall } from "@/server/mass-email-api";
import { payLaterStatusFor, paymentsConfigured, refreshAccount } from "@/server/stripe";

/**
 * GET ?company_id=: Settings › Payments and Deposits in the Android app: whether Affirm and
 * Klarna are on in the shop's Stripe account (docs/design/2026-11-16-autopay.md), and whether
 * it takes payments (Import Saved Cards shows then), and which Stripe account payments go to
 * (owner, 2026-12-01). Owners and admins. Answers {payOverTime: "<status line>", ready: boolean,
 * account: {id, email, name} | null}.
 */
export async function GET(request: Request) {
  const companyId = new URL(request.url).searchParams.get("company_id");
  const call = await managerCall(request, companyId, "Only owners and admins can see this.");
  if (call instanceof Response) return call;
  try {
    const { data } = await call.session.db
      .from("company")
      .select("settings")
      .eq("id", call.companyId)
      .single();
    const read = (columns: string) =>
      call.session.db
        .from("stripe_account")
        .select(columns)
        .eq("company_id", call.companyId)
        .maybeSingle();
    let res = await read("stripe_account_id, charges_enabled, email, display_name");
    // A database without 20261022006400 yet.
    if (res.error) res = await read("stripe_account_id, charges_enabled");
    const account = res.data as {
      stripe_account_id: string;
      charges_enabled: boolean;
      email?: string | null;
      display_name?: string | null;
    } | null;
    let email = account?.email ?? null;
    let name = account?.display_name ?? null;
    if (account && !email && paymentsConfigured()) {
      const label = await refreshAccount(call.companyId, account.stripe_account_id).catch(
        () => null,
      );
      email = label?.email ?? null;
      name = label?.name ?? name;
    }
    const on = payOverTimeOn(data?.settings);
    return Response.json({
      payOverTime: payOverTimeStatus(on, on ? await payLaterStatusFor(call.companyId) : null),
      ready: Boolean(account?.charges_enabled) && paymentsConfigured(),
      account: account ? { id: account.stripe_account_id, email, name } : null,
    });
  } catch {
    return jsonError("Couldn’t reach Stripe. Try again shortly.", 500);
  }
}
