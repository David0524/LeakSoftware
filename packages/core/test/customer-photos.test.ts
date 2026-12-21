import { describe, expect, it } from "vitest";
import { customerPhotoGroups, showAllPhotos } from "../src";

const tz = "America/Phoenix";
const photo = (id: string, taken_at: string, job_id = "j1", job_number: number | null = 1042) => ({
  id,
  taken_at,
  job_id,
  job_number,
  job_type: "detection" as const,
});

describe("a customer's photos (owner, 2026-12-21)", () => {
  const photos = [
    photo("a", "2026-12-03T17:00:00Z"),
    photo("b", "2026-12-04T05:00:00Z"), // still Dec 3 in Phoenix
    photo("c", "2025-06-01T17:00:00Z", "j0", 7),
    photo("d", "2026-12-03T18:00:00Z", "j2", null),
  ];

  it("groups them by the shop's day and the job, newest first", () => {
    expect(customerPhotoGroups(photos, tz)).toEqual([
      {
        key: "2026-12-03|j1",
        date: "Dec 3, 2026",
        job: "Job #1042 · Leak detection",
        job_id: "j1",
        photo_ids: ["b", "a"],
      },
      {
        key: "2026-12-03|j2",
        date: "Dec 3, 2026",
        job: "New job · Leak detection",
        job_id: "j2",
        photo_ids: ["d"],
      },
      {
        key: "2025-06-01|j0",
        date: "Jun 1, 2025",
        job: "Job #7 · Leak detection",
        job_id: "j0",
        photo_ids: ["c"],
      },
    ]);
  });

  it("shows only the newest until Show All", () => {
    expect(customerPhotoGroups(photos, tz, 2).map((g) => g.photo_ids)).toEqual([["b"], ["d"]]);
    expect(showAllPhotos(48)).toBe("Show All 48 Photos");
  });

  it("is empty without photos", () => expect(customerPhotoGroups([], tz)).toEqual([]));
});
