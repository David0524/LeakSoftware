import { dateFormat } from "./intl";
import { localDate } from "./job-list";
import type { Markup } from "./media";
import { JOB_TYPE_LABELS, type JobType } from "./models";

// A customer's page shows every photo from their jobs (owner, 2026-12-21: "Should be dated and
// tied to a job as well"): newest first, under the day it was taken and the job it's from. The
// website and both apps group them with these rules.

export const CUSTOMER_PHOTOS_TITLE = "Photos";
export const CUSTOMER_PHOTOS_EMPTY = "No photos yet";
/** The apps, when the server can't be reached: only recent jobs' photos are on the phone. */
export const CUSTOMER_PHOTOS_OFFLINE = "Older photos show when there’s a signal.";
export const CUSTOMER_PHOTOS_OPEN_JOB = "Open Job";
/** How many show before Show All. */
export const CUSTOMER_PHOTOS_FIRST = 12;

export interface CustomerPhoto {
  id: string;
  job_id: string;
  job_number: number | null;
  job_type: JobType;
  /** When it was taken (captured_at, else when it was saved). */
  taken_at: string;
  caption: string | null;
  width: number | null;
  height: number | null;
  markup: Markup | null;
  /** A link to the file that works for an hour, or null when it couldn't be made. */
  url: string | null;
}

export interface CustomerPhotoGroup {
  /** The day and the job, unique on the page. */
  key: string;
  /** "Dec 3, 2026", in the shop's time zone. */
  date: string;
  /** "Job #1042 · Leak detection". */
  job: string;
  job_id: string;
  photo_ids: string[];
}

type Grouped = Pick<CustomerPhoto, "id" | "job_id" | "job_number" | "job_type" | "taken_at">;

export function customerPhotoJob(p: Pick<CustomerPhoto, "job_number" | "job_type">): string {
  return `${p.job_number != null ? `Job #${p.job_number}` : "New job"} · ${JOB_TYPE_LABELS[p.job_type]}`;
}

/** The day it was taken, always with its year: "Dec 3, 2026". */
export function customerPhotoDate(takenAt: string, timeZone: string): string {
  return dateFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(takenAt));
}

/** "Show All 48 Photos". */
export function showAllPhotos(count: number): string {
  return `Show All ${count} Photos`;
}

/** Newest first, a group per day and job; only the newest `limit` photos when given. */
export function customerPhotoGroups(
  photos: Grouped[],
  timeZone: string,
  limit = Infinity,
): CustomerPhotoGroup[] {
  const newest = [...photos].sort(
    (a, b) => Date.parse(b.taken_at) - Date.parse(a.taken_at) || (a.id < b.id ? 1 : -1),
  );
  const groups = new Map<string, CustomerPhotoGroup>();
  for (const p of newest.slice(0, limit)) {
    const key = `${localDate(new Date(p.taken_at), timeZone)}|${p.job_id}`;
    const group = groups.get(key);
    if (group) group.photo_ids.push(p.id);
    else
      groups.set(key, {
        key,
        date: customerPhotoDate(p.taken_at, timeZone),
        job: customerPhotoJob(p),
        job_id: p.job_id,
        photo_ids: [p.id],
      });
  }
  return [...groups.values()];
}
