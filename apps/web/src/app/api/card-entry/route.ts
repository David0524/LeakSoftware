import { siteOrigin } from "@/lib/origin";
import { clientFromRequest, jsonError } from "@/server/bearer";
import { failureMessage, failureStatus } from "@/server/failures";
import { startPhoneCard } from "@/server/phone-card";
import { PaymentsNotConfigured } from "@/server/stripe";

/**
 * POST {customer_id} or {invoice_id}: Add Card by Phone and Take Card by Phone in the apps
 * (owner, 2026-12-21). Owners and admins; the database refuses anyone else. Answers {url}: the
 * card form, good for 30 minutes, for the app's in-app browser.
 */
export async function POST(request: Request) {
  const db = await clientFromRequest(request);
  if (!db) return jsonError("Sign in again.", 401);
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const invoice = typeof body.invoice_id === "string" ? body.invoice_id : null;
  const customer = typeof body.customer_id === "string" ? body.customer_id : null;
  if (!invoice && !customer) return jsonError("Pick a customer or an invoice.", 400);
  try {
    const entry = await startPhoneCard(
      db,
      invoice ? { kind: "invoice", id: invoice } : { kind: "customer", id: customer! },
    );
    return Response.json({ url: `${await siteOrigin()}/in-app/card/${entry.pass}` });
  } catch (e) {
    if (e instanceof PaymentsNotConfigured) return jsonError(e.message, 400);
    return jsonError(failureMessage(e), failureStatus(e));
  }
}
