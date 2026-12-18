import { cookies } from "next/headers";
import { ACTIVE_COMPANY_COOKIE, getUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";

/**
 * GET ?conversation=ID (optional): a fingerprint of the shop's Messages, for the Messages pages,
 * which ask every few seconds and fetch themselves again only when it changes (owner,
 * 2026-12-18: cut Vercel's and the database's cost). Before, they rebuilt the whole page every
 * 10 or 20 seconds: up to 200 conversations, 200 texts and 100 calls with their transcripts,
 * and a signed link for every picture, whether or not anything had come in.
 *
 * The fingerprint is how many conversations there are and when the latest changed (a new text
 * or call, read or unread, a customer linked; every change bumps updated_at), and for an open
 * conversation when its latest text or call changed (a delivery status, a voicemail's
 * transcript). Three small indexed queries, through the database's row security.
 */
export async function GET(request: Request) {
  const user = await getUser();
  if (!user) return Response.json({ error: "Sign in again." }, { status: 401 });
  const conversation = new URL(request.url).searchParams.get("conversation");
  if (conversation && !isUuid(conversation))
    return Response.json({ error: "Send a conversation id." }, { status: 400 });
  const supabase = await createClient();
  let list = supabase.from("conversation").select("updated_at", { count: "exact" });
  const company = (await cookies()).get(ACTIVE_COMPANY_COOKIE)?.value;
  if (company && isUuid(company)) list = list.eq("company_id", company);
  const latest = (table: "text_message" | "call_log") =>
    supabase
      .from(table)
      .select("updated_at")
      .eq("conversation_id", conversation!)
      .order("updated_at", { ascending: false })
      .limit(1);
  const [all, texts, calls] = await Promise.all([
    list.order("updated_at", { ascending: false }).limit(1),
    conversation ? latest("text_message") : null,
    conversation ? latest("call_log") : null,
  ]);
  if (all.error || texts?.error || calls?.error)
    return Response.json({ error: "Try again." }, { status: 503 });
  const token = [
    all.count ?? 0,
    all.data?.[0]?.updated_at ?? "",
    texts?.data?.[0]?.updated_at ?? "",
    calls?.data?.[0]?.updated_at ?? "",
  ].join(":");
  return Response.json({ token }, { headers: { "Cache-Control": "no-store" } });
}
