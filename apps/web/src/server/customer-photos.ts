import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CustomerPhoto, JobType, Markup } from "@leakbook/core";

/** Rows per request (PostgREST returns at most 1,000), and links signed per request. */
const PAGE = 1000;
const SIGN = 500;

interface PhotoRow {
  id: string;
  job_id: string;
  captured_at: string | null;
  created_at: string;
  caption: string | null;
  width: number | null;
  height: number | null;
  markup: Markup | null;
  storage_path: string | null;
  job: { number: number | null; type: JobType };
}

/**
 * Every photo from the customer's jobs (owner, 2026-12-21), for their page on the website and,
 * through /api/customers/[id]/photos, in the apps: phones keep only recent jobs. Row security
 * decides which jobs `db`'s person sees. Photos still waiting on a phone aren't here yet.
 */
export async function customerPhotos(
  db: SupabaseClient,
  customerId: string,
): Promise<CustomerPhoto[]> {
  const rows: PhotoRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("media")
      .select(
        "id, job_id, captured_at, created_at, caption, width, height, markup, storage_path, job:job!media_job_id_company_id_fkey!inner(number, type, property:property!job_property_id_company_id_fkey!inner(customer_id))",
      )
      .eq("kind", "photo")
      .eq("upload_state", "uploaded")
      .not("storage_path", "is", null)
      .is("deleted_at", null)
      .is("job.deleted_at", null)
      // A standalone quote isn't a job yet (isQuoteJob).
      .neq("job.status", "quote")
      .eq("job.property.customer_id", customerId)
      .is("job.property.deleted_at", null)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data as unknown as PhotoRow[]));
    if (data.length < PAGE) break;
  }

  const paths = rows.map((r) => r.storage_path!);
  const batches = Array.from({ length: Math.ceil(paths.length / SIGN) }, (_, i) =>
    paths.slice(i * SIGN, (i + 1) * SIGN),
  );
  const signed = await Promise.all(
    batches.map((b) => db.storage.from("media").createSignedUrls(b, 3600)),
  );
  const urls = new Map(signed.flatMap((s) => (s.data ?? []).map((d) => [d.path, d.signedUrl])));

  return rows.map((r) => ({
    id: r.id,
    job_id: r.job_id,
    job_number: r.job.number,
    job_type: r.job.type,
    taken_at: r.captured_at ?? r.created_at,
    caption: r.caption,
    width: r.width,
    height: r.height,
    markup: r.markup,
    url: urls.get(r.storage_path!) || null,
  }));
}
