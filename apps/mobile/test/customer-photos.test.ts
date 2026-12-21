import { describe, expect, it } from "vitest";
import type { CustomerPhoto, Job, Media, Property } from "@leakbook/core";
import { mergeCustomerPhotos, phoneCustomerPhotos } from "../src/lib/customerPhotos";

// A customer's photos in the app (owner, 2026-12-21): the server has every job's; the phone
// adds its own, such as one still waiting to upload.

const media = (id: string, job_id: string, over: object = {}) =>
  ({
    id,
    job_id,
    kind: "photo",
    captured_at: "2026-12-03T17:00:00Z",
    created_at: "2026-12-03T17:01:00Z",
    caption: null,
    width: 4,
    height: 3,
    markup: null,
    ...over,
  }) as unknown as Media;
const properties = [
  { id: "p1", customer_id: "c1" },
  { id: "p2", customer_id: "c2" },
] as unknown as Property[];
const jobs = [
  { id: "j1", property_id: "p1", number: 1042, type: "repair", status: "done" },
  { id: "j2", property_id: "p2", number: 7, type: "repair", status: "done" },
  { id: "q1", property_id: "p1", number: 8, type: "repair", status: "quote" },
] as unknown as Job[];

describe("a customer's photos on the phone", () => {
  it("takes photos from their jobs only, not recordings, other customers, or quotes", () => {
    const found = phoneCustomerPhotos(
      "c1",
      [
        media("a", "j1"),
        media("b", "j2"),
        media("v", "j1", { kind: "video" }),
        media("q", "q1"),
        media("n", "j1", { captured_at: null }),
      ],
      jobs,
      properties,
    );
    expect(found.map((p) => [p.id, p.job_number, p.taken_at])).toEqual([
      ["a", 1042, "2026-12-03T17:00:00Z"],
      ["n", 1042, "2026-12-03T17:01:00Z"],
    ]);
  });

  it("adds the server's older photos, and keeps the phone's caption with the server's link", () => {
    const phone = phoneCustomerPhotos(
      "c1",
      [media("a", "j1", { caption: "New" }), media("w", "j1")],
      jobs,
      properties,
    );
    const server = [
      { ...phone[0]!, caption: "Old", url: "https://x/a" },
      { ...phone[0]!, id: "z", job_id: "old", url: "https://x/z" },
    ] as CustomerPhoto[];
    const merged = mergeCustomerPhotos(phone, server);
    expect(merged.map((p) => [p.id, p.caption, p.url])).toEqual([
      ["a", "New", "https://x/a"],
      ["z", "New", "https://x/z"],
      ["w", null, null],
    ]);
    expect(mergeCustomerPhotos(phone, null)).toHaveLength(2);
  });
});
