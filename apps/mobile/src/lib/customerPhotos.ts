import {
  isQuoteJob,
  type CustomerPhoto,
  type Job,
  type Media,
  type Property,
} from "@leakbook/core";

type Kept<T> = T & { deleted_at?: string | null };

/** The customer's photos whose jobs are on this phone. */
export function phoneCustomerPhotos(
  customerId: string,
  media: Kept<Media>[],
  jobs: Kept<Job>[],
  properties: Kept<Property>[],
): CustomerPhoto[] {
  const pools = new Set(
    properties.filter((p) => p.customer_id === customerId && !p.deleted_at).map((p) => p.id),
  );
  const theirs = new Map(
    jobs
      .filter((j) => pools.has(j.property_id) && !j.deleted_at && !isQuoteJob(j))
      .map((j) => [j.id, j]),
  );
  return media.flatMap((m) => {
    const job = theirs.get(m.job_id);
    if (!job || m.kind !== "photo" || m.deleted_at) return [];
    return [
      {
        id: m.id,
        job_id: m.job_id,
        job_number: job.number ?? null,
        job_type: job.type,
        taken_at: m.captured_at ?? m.created_at,
        caption: m.caption,
        width: m.width,
        height: m.height,
        markup: m.markup,
        url: null,
      },
    ];
  });
}

/**
 * The phone's photos and the server's as one list. The phone's caption and markup win (they may
 * not have synced yet), with the server's link to the file.
 */
export function mergeCustomerPhotos(
  phone: CustomerPhoto[],
  server: CustomerPhoto[] | null,
): CustomerPhoto[] {
  const merged = new Map((server ?? []).map((p) => [p.id, p]));
  for (const p of phone) merged.set(p.id, { ...p, url: merged.get(p.id)?.url ?? null });
  return [...merged.values()];
}
