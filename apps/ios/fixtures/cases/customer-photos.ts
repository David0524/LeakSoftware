import {
  CUSTOMER_PHOTOS_EMPTY,
  CUSTOMER_PHOTOS_FIRST,
  CUSTOMER_PHOTOS_OFFLINE,
  CUSTOMER_PHOTOS_OPEN_JOB,
  CUSTOMER_PHOTOS_TITLE,
  customerPhotoDate,
  customerPhotoGroups,
  showAllPhotos,
  type CustomerPhoto,
  type JobType,
} from "@leakbook/core";
import { rule, type ModuleCases } from "../case";

// customer-photos.ts (owner, 2026-12-21): the photos on a customer's page, by day and job.

const TZ = "America/Phoenix";
const photo = (
  id: string,
  taken_at: string,
  job_id: string,
  job_number: number | null,
  job_type: JobType,
): CustomerPhoto => ({
  id,
  job_id,
  job_number,
  job_type,
  taken_at,
  caption: null,
  width: 2048,
  height: 1536,
  markup: null,
  url: null,
});
const photos = [
  photo("a", "2026-12-03T17:00:00Z", "j1", 1042, "detection"),
  // Still December 3 in Phoenix.
  photo("b", "2026-12-04T05:00:00.250+00:00", "j1", 1042, "detection"),
  photo("c", "2025-06-01T17:00:00Z", "j0", 7, "maintenance"),
  photo("d", "2026-12-03T18:00:00Z", "j2", null, "repair"),
  photo("e", "2026-12-03T17:00:00Z", "j1", 1042, "detection"),
];

export const customerPhotos: ModuleCases = {
  CUSTOMER_PHOTOS_TEXTS: rule(
    (): Record<string, string | number> => ({
      CUSTOMER_PHOTOS_TITLE,
      CUSTOMER_PHOTOS_EMPTY,
      CUSTOMER_PHOTOS_OFFLINE,
      CUSTOMER_PHOTOS_OPEN_JOB,
      CUSTOMER_PHOTOS_FIRST,
    }),
    [[]],
  ),
  showAllPhotos: rule((n: number) => showAllPhotos(n), [[13], [480]]),
  customerPhotoDate: rule(
    (at: string, tz: string) => customerPhotoDate(at, tz),
    [
      ["2026-12-04T05:00:00Z", TZ],
      ["2026-12-04T05:00:00Z", "America/New_York"],
      ["2027-01-01T06:59:59Z", TZ],
    ],
  ),
  customerPhotoGroups: rule(
    (p: CustomerPhoto[], tz: string, limit: number | null) =>
      customerPhotoGroups(p, tz, limit ?? undefined),
    [
      [photos, TZ, null],
      [photos, "America/New_York", null],
      [photos, TZ, 2],
      [[], TZ, 12],
    ],
  ),
};
