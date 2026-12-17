import { describe, expect, it } from "vitest";
import {
  ARRIVAL_WORDS,
  arrivalChange,
  ROUTING_DEFAULTS,
  jobScheduleLabel,
  plannedLabel,
  estimateDriveMinutes,
  localMinutes,
  moveJobChange,
  planDay,
  stopFor,
  stopTimeLabel,
  timeRoute,
  windowColumns,
  windowLabel,
  windowLength,
  windowMinutes,
  windowOnDate,
  windowSummary,
  zonedMinutesToIso,
  type PlanContext,
  type PlanJob,
} from "../src";

// Arrival windows on a job (owner, 2026-12-17; docs/plans/arrival-windows.md).

const TZ = "America/Phoenix";
const DAY = "2026-10-21";
const ctx: PlanContext = {
  timeZone: TZ,
  settings: ROUTING_DEFAULTS,
  depot: { lat: 33.44879, lng: -112.07711 },
  today: "2026-10-20",
  nowMin: 7 * 60,
};
const at = (hhmm: string, date = DAY) => {
  const [h, m] = hhmm.split(":").map(Number);
  return zonedMinutesToIso(date, h! * 60 + m!, TZ);
};
const job = (over: Partial<PlanJob> & { id: string }): PlanJob => ({
  status: "scheduled",
  assigned_user_id: "tony",
  second_tech_id: null,
  scheduled_start: null,
  scheduled_end: null,
  route_order: null,
  arrival_fixed: false,
  property: { latitude: 33.45, longitude: -112.0 },
  ...over,
});
const windowed = (id: string, from: string, hours: number, over: Partial<PlanJob> = {}) =>
  job({
    id,
    ...windowColumns(DAY, from, hours * 60, TZ),
    scheduled_start: at(from),
    scheduled_end: new Date(Date.parse(at(from)) + 60 * 60_000).toISOString(),
    ...over,
  });

describe("words", () => {
  it("says a window with AM or PM once when both ends share it", () => {
    expect(windowLabel(9 * 60, 11 * 60)).toBe("9:00–11:00 AM");
    expect(windowLabel(11 * 60 + 30, 13 * 60 + 30)).toBe("11:30 AM–1:30 PM");
    expect(windowLabel(13 * 60, 17 * 60)).toBe("1:00–5:00 PM");
  });

  it("shows the window first, else the planned time", () => {
    const j = windowed("a", "09:00", 2, { scheduled_start: at("09:40") });
    expect(stopTimeLabel(j, TZ)).toBe("9:00–11:00 AM");
    expect(windowSummary(j, TZ)).toBe("Arrive 9:00–11:00 AM · planned 9:40 AM");
    const plain = job({ id: "b", scheduled_start: at("13:15") });
    expect(stopTimeLabel(plain, TZ)).toBe("1:15 PM");
    expect(windowSummary(plain, TZ)).toBeNull();
    expect(stopTimeLabel(job({ id: "c" }), TZ)).toBeNull();
  });
});

describe("the window's times", () => {
  it("is a start and a length, on the job's day", () => {
    const cols = windowColumns(DAY, "09:30", 120, TZ);
    expect(cols).toEqual({ arrival_from: at("09:30"), arrival_to: at("11:30") });
    expect(windowMinutes(cols, TZ)).toEqual({ fromMin: 570, toMin: 690 });
    expect(windowLength(cols)).toBe(120);
    expect(windowMinutes({}, TZ)).toBeNull();
    expect(windowLength({ arrival_from: null, arrival_to: null })).toBeNull();
  });

  it("keeps its clock times on another day", () => {
    const cols = windowColumns(DAY, "14:00", 180, TZ);
    expect(windowOnDate(cols, "2026-10-23", TZ)).toEqual({
      arrival_from: at("14:00", "2026-10-23"),
      arrival_to: at("17:00", "2026-10-23"),
    });
    expect(windowOnDate({}, "2026-10-23", TZ)).toEqual({ arrival_from: null, arrival_to: null });
  });
});

describe("planning", () => {
  const sctx = { timeZone: TZ, settings: ROUTING_DEFAULTS, techId: "tony" };

  it("lets a stop start anywhere in its window", () => {
    const s = stopFor(windowed("a", "10:00", 2), sctx);
    expect(s).toMatchObject({ movable: true, earliestMin: 600, latestMin: 720 });
    expect(s.fixedStartMin).toBeNull();
    // On today, not before now either.
    expect(stopFor(windowed("a", "06:00", 2), { ...sctx, nowMin: 7 * 60 })).toMatchObject({
      earliestMin: 420,
      latestMin: 480,
    });
  });

  it("keeps a time lock's exact time over its window", () => {
    const s = stopFor(windowed("a", "10:00", 2, { lock_time: true }), sctx);
    expect(s).toMatchObject({ movable: false, fixedStartMin: 600 });
    expect(s.latestMin).toBeUndefined();
  });

  it("is late only after the window ends", () => {
    const route = (latestMin: number) =>
      timeRoute(
        [{ id: "a", location: null, durationMin: 60, earliestMin: 9 * 60, latestMin }],
        null,
        { startMin: 8 * 60, endMin: 17 * 60 },
        () => 0,
      );
    expect(route(11 * 60).lateMin).toBe(0);
    expect(route(8 * 60 + 30).lateMin).toBe(30);
  });

  it("Optimize keeps each stop inside its window", () => {
    const jobs = [
      windowed("a", "08:00", 1, { property: { latitude: 33.6, longitude: -112.2 } }),
      windowed("b", "13:00", 2, { property: { latitude: 33.45, longitude: -112.07 } }),
      windowed("c", "10:00", 2, { property: { latitude: 33.3, longitude: -111.9 } }),
    ];
    const r = planDay(ctx, "tony", DAY, jobs, estimateDriveMinutes);
    expect(r.error).toBeUndefined();
    for (const j of jobs) {
      const u = r.updates.find((x) => x.id === j.id);
      const start = localMinutes(u?.scheduled_start ?? j.scheduled_start!, TZ);
      const w = windowMinutes(j, TZ)!;
      expect(start).toBeGreaterThanOrEqual(w.fromMin);
      expect(start).toBeLessThanOrEqual(w.toMin);
    }
    expect(r.detail ?? "").not.toMatch(/arrival window/);
  });

  it("Optimize says when a stop can't make its window", () => {
    const jobs = [
      windowed("a", "08:00", 1, { scheduled_end: at("12:00") }),
      windowed("b", "09:00", 1, { lock_time: true, scheduled_start: at("08:00") }),
    ];
    const r = planDay(ctx, "tony", DAY, jobs, estimateDriveMinutes);
    expect(`${r.message} ${r.detail ?? ""}`).toMatch(/1 stop misses its arrival window/);
  });
});

describe("moving a stop", () => {
  const base = {
    tech: "tony",
    seesAll: true,
    userId: "tony",
  };

  it("takes its window to the new day and starts inside it", () => {
    const j = windowed("a", "13:00", 2);
    const r = moveJobChange(
      ctx,
      { ...base, job: j, date: "2026-10-22", index: 0, targetDay: [], fromDay: [j] },
      estimateDriveMinutes,
    );
    expect(r.error).toBeUndefined();
    const mine = r.updates[0]!;
    expect(mine.arrival_from).toBe(at("13:00", "2026-10-22"));
    expect(mine.arrival_to).toBe(at("15:00", "2026-10-22"));
    const start = localMinutes(mine.scheduled_start!, TZ);
    expect(start).toBeGreaterThanOrEqual(13 * 60);
    expect(start).toBeLessThanOrEqual(15 * 60);
    expect(r.message).toBe("Moved.");
  });

  it("says when it lands where it misses its window", () => {
    const long = job({
      id: "x",
      scheduled_start: at("08:00"),
      scheduled_end: at("12:00"),
      lock_time: true,
    });
    const j = windowed("a", "08:00", 1);
    const r = moveJobChange(
      ctx,
      { ...base, job: j, date: DAY, index: 1, targetDay: [long, j], fromDay: [long, j] },
      estimateDriveMinutes,
    );
    expect(r.message).toBe("Moved. It misses its 8:00–9:00 AM window.");
  });

  it("clears the window when it comes off the schedule", () => {
    const j = windowed("a", "09:00", 2);
    const r = moveJobChange(
      ctx,
      { ...base, job: j, tech: null, date: null, index: 0, targetDay: [], fromDay: [j] },
      estimateDriveMinutes,
    );
    expect(r.updates[0]).toMatchObject({ arrival_from: null, arrival_to: null });
  });
});

describe("the job page", () => {
  it("says when with the window in place of the time, and the planned arrival under it", () => {
    const j = windowed("a", "09:00", 2, { scheduled_start: at("09:40") });
    const day = new Date(at("12:00"));
    expect(jobScheduleLabel(j, day, TZ)).toBe("9:00–11:00 AM");
    expect(jobScheduleLabel(j, new Date(at("12:00", "2026-10-19")), TZ)).toMatch(
      /^Wed, Oct 21, 9:00–11:00 AM$|^Wed Oct 21, 9:00–11:00 AM$/,
    );
    expect(plannedLabel(j, TZ)).toBe("Planned 9:40 AM");
    const plain = job({ id: "b", scheduled_start: at("13:15") });
    expect(jobScheduleLabel(plain, day, TZ)).toMatch(/^1:15\sPM$/);
    expect(plannedLabel(plain, TZ)).toBeNull();
    expect(ARRIVAL_WORDS.help({ fromMin: 540, toMin: 660 })).toBe(
      "The customer is told 9:00–11:00 AM. Optimize picks the arrival inside it, and the job stays on its day.",
    );
  });
});

describe("the apps' Arrival sheet", () => {
  it("sets a window on the job's day, moving a planned arrival outside it to its start", () => {
    const j = job({ id: "a", scheduled_start: at("14:00"), scheduled_end: at("15:30") });
    expect(arrivalChange(j, { time: "09:00", lengthMin: 120 }, TZ)).toEqual({
      id: "a",
      arrival_from: at("09:00"),
      arrival_to: at("11:00"),
      scheduled_start: at("09:00"),
      scheduled_end: new Date(Date.parse(at("10:30"))).toISOString(),
    });
    // Inside it already: only the window.
    expect(arrivalChange(j, { time: "13:00", lengthMin: 180 }, TZ)).toEqual({
      id: "a",
      arrival_from: at("13:00"),
      arrival_to: at("16:00"),
    });
  });

  it("clears a window, and changes nothing when nothing would change", () => {
    const w = windowed("a", "09:00", 2);
    expect(arrivalChange(w, null, TZ)).toEqual({ id: "a", arrival_from: null, arrival_to: null });
    expect(arrivalChange(w, { time: "09:00", lengthMin: 120 }, TZ)).toBeNull();
    expect(arrivalChange(job({ id: "b", scheduled_start: at("09:00") }), null, TZ)).toBeNull();
    expect(arrivalChange(job({ id: "c" }), { time: "09:00", lengthMin: 60 }, TZ)).toBeNull();
  });
});
