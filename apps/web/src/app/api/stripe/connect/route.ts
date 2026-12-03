import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getOffice } from "@/lib/auth";
import { siteOrigin } from "@/lib/origin";
import { CONNECT_STATE_COOKIE, type ConnectResult } from "@/lib/stripe-connect";
import { AccountTaken, connectExistingAccount } from "@/server/stripe";

/**
 * GET: Stripe sends the owner back here after they pick their existing Stripe account
 * (owner, 2026-12-03; server/stripe.ts connectExistingAccount). Checks the trip started from
 * this browser for this shop, connects the account, and returns to Settings › Payments.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = await siteOrigin();
  const back = (result: ConnectResult) =>
    NextResponse.redirect(`${origin}/settings/payments?connect=${result}`, 303);

  const jar = await cookies();
  const saved = jar.get(CONNECT_STATE_COOKIE)?.value ?? "";
  jar.delete({ name: CONNECT_STATE_COOKIE, path: "/api/stripe/connect" });
  const [state, companyId] = saved.split(".");

  // The owner closed Stripe's page or said no.
  if (url.searchParams.get("error")) return back("canceled");
  const code = url.searchParams.get("code");
  if (!code || !state || state !== url.searchParams.get("state")) return back("expired");

  const office = await getOffice();
  // Only the owner who started it, for the same shop (an owner can switch shops meanwhile).
  if (!office.isOwner || office.company.id !== companyId) return back("expired");
  try {
    await connectExistingAccount(office.company.id, code, origin);
  } catch (e) {
    if (e instanceof AccountTaken) return back("taken");
    console.error("Stripe connect failed", e);
    return back("failed");
  }
  return back("connected");
}
