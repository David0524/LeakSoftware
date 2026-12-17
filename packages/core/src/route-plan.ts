// Turning a shop's jobs into routes and back (routing, owner request 2026-10-13). Pure: the
// server loads the jobs and drive times, these functions decide the stops, what planning may
// move, and the rows to save.

import { formatAddress, zonedTimeToIso } from "./forms";
import { formatSchedule, localDate } from "./job-list";
import type { JobChange } from "./schedule-moves";
import type { Job, Property } from "./models";
import {
  clockToMinutes,
  minutesLabel,
  minutesToClock,
  type LatLng,
  type RouteStop,
  type TimedRoute,
  type WorkDay,
} from "./routing";
import { dateFormat } from "./intl";

// ---------------------------------------------------------------------------
// Settings › Scheduling
// ---------------------------------------------------------------------------

export interface RoutingSettings {
  /** Techs leave the shop ("08:00"). */
  dayStart: string;
  /** Back at the shop by ("17:00"). */
  dayEnd: string;
  /** Arrival window customers are told, in minutes; 0 = an exact time. */
  windowMin: number;
  /** How long a job takes when it has no end time. */
  jobMinutes: number;
  /** Days suggestions may use (0 = Sunday … 6 = Saturday). */
  workDays: number[];
}

export const ROUTING_DEFAULTS: RoutingSettings = {
  dayStart: "08:00",
  dayEnd: "17:00",
  windowMin: 0,
  jobMinutes: 150,
  workDays: [1, 2, 3, 4, 5],
};

export const ARRIVAL_WINDOWS = [0, 60, 120, 240] as const;

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The shop's scheduling settings from company.settings.routing, with defaults filled in. */
export function routingSettings(settings: unknown): RoutingSettings {
  const raw = ((settings as { routing?: Record<string, unknown> } | null)?.routing ?? {}) as Record<
    string,
    unknown
  >;
  const clock = (v: unknown, fallback: string) =>
    typeof v === "string" && CLOCK.test(v) ? v : fallback;
  const dayStart = clock(raw.day_start, ROUTING_DEFAULTS.dayStart);
  let dayEnd = clock(raw.day_end, ROUTING_DEFAULTS.dayEnd);
  if (clockToMinutes(dayEnd) <= clockToMinutes(dayStart)) dayEnd = ROUTING_DEFAULTS.dayEnd;
  const window = Number(raw.arrival_window_minutes);
  const minutes = Number(raw.job_minutes);
  const days = Array.isArray(raw.work_days)
    ? [
        ...new Set(
          raw.work_days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6),
        ),
      ]
    : null;
  return {
    dayStart,
    dayEnd,
    windowMin: (ARRIVAL_WINDOWS as readonly number[]).includes(window) ? window : 0,
    jobMinutes: Number.isInteger(minutes) && minutes >= 15 && minutes <= 720 ? minutes : 150,
    workDays: days && days.length ? days.sort() : ROUTING_DEFAULTS.workDays,
  };
}

export function workDay(s: RoutingSettings): WorkDay {
  return { startMin: clockToMinutes(s.dayStart), endMin: clockToMinutes(s.dayEnd) };
}

/** Day of the week for "2026-10-13" (0 = Sunday). */
export function weekday(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

// ---------------------------------------------------------------------------
// Places
// ---------------------------------------------------------------------------

/** Minutes after midnight, in the shop's time zone, of an instant. */
export function localMinutes(iso: string, timeZone: string): number {
  const parts = dateFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(iso));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return get("hour") * 60 + get("minute");
}

type Located = Pick<Property, "latitude" | "longitude">;

export function propertyLocation(p: Located | null | undefined): LatLng | null {
  return p && p.latitude != null && p.longitude != null
    ? { lat: p.latitude, lng: p.longitude }
    : null;
}

/** An address the routing service suggests as it's typed (Mapbox, temporary). */
export interface AddressSuggestion {
  line1: string;
  city: string;
  state: string;
  postal_code: string;
  /** The whole address, for the list ("123 Main St, Phoenix, Arizona 85001"). */
  label: string;
}

/** What the "not on the map" warning says, everywhere it shows (owner, 2026-10-20). */
export const NOT_ON_MAP = {
  title: "Not found on the map",
  detail:
    "Routes and drive times leave this stop out until its address is found. Check the address, pick one of the suggestions as you type it, or mark the spot at the pool.",
  short: "Not on map",
} as const;

/**
 * Whether a pool's address was found on the map (owner, 2026-10-20: "we need an indicator for
 * when address doesn't register"): "found" when it has coordinates for its current address,
 * "missing" when it has an address but no coordinates for it (not found, or changed since),
 * null when there's no address or no routing service to look it up with.
 */
export function mapStatus(
  p:
    | (Pick<Property, "address_line1" | "city" | "state" | "postal_code"> &
        Located & { geocoded_address?: string | null })
    | null
    | undefined,
  routing: boolean,
): "found" | "missing" | null {
  if (!p || !routing) return null;
  const address = formatAddress(p);
  if (!p.address_line1?.trim() || !address) return null;
  const located = propertyLocation(p) !== null;
  // Pools located before lookups were kept with their address count as found.
  if (located && (p.geocoded_address == null || p.geocoded_address === address)) return "found";
  return "missing";
}

// ---------------------------------------------------------------------------
// Jobs as stops
// ---------------------------------------------------------------------------

export type PlanJob = Pick<
  Job,
  | "id"
  | "status"
  | "assigned_user_id"
  | "second_tech_id"
  | "scheduled_start"
  | "scheduled_end"
  | "route_order"
  | "arrival_fixed"
  | "lock_day"
  | "lock_time"
> &
  Partial<Pick<Job, "arrival_from" | "arrival_to">> & { property: Located | null };

export type LockReason = "fixed" | "time" | "started" | "two_techs";

export const LOCK_LABELS: Record<LockReason, string> = {
  fixed: "Locked",
  time: "Time locked",
  started: "Started",
  two_techs: "Two techs",
};

/** A job's locks (owner, 2026-10-20: "locks for jobs whether that's day, time, or both"). */
export type JobLock = "none" | "day" | "time" | "both";

export const JOB_LOCKS: JobLock[] = ["none", "day", "time", "both"];

/** The lock picker's segments, and what a locked card says. */
export const JOB_LOCK_LABELS: Record<JobLock, { segment: string; tag: string | null }> = {
  none: { segment: "None", tag: null },
  day: { segment: "Day", tag: "Day locked" },
  time: { segment: "Time", tag: "Time locked" },
  both: { segment: "Both", tag: "Locked" },
};

/** What each lock keeps, for the picker's footnote. */
export const JOB_LOCK_HELP: Record<JobLock, string> = {
  none: "Planning may move it to another day and time.",
  day: "Stays on its day. Planning may change its time that day.",
  time: "Keeps its time. Planning may move it to another day at that time.",
  both: "Stays on its day and time.",
};

/** Which lock a job has. A job saved before locks with a fixed time is locked both ways. */
export function jobLock(
  job: Partial<Pick<Job, "lock_day" | "lock_time" | "arrival_fixed">>,
): JobLock {
  const day = !!job.lock_day || !!job.arrival_fixed;
  const time = !!job.lock_time || !!job.arrival_fixed;
  return day && time ? "both" : day ? "day" : time ? "time" : "none";
}

/** The columns a lock sets. */
export function lockColumns(lock: JobLock): {
  lock_day: boolean;
  lock_time: boolean;
  arrival_fixed: boolean;
} {
  const lock_day = lock === "day" || lock === "both";
  const lock_time = lock === "time" || lock === "both";
  return { lock_day, lock_time, arrival_fixed: lock_day && lock_time };
}

/**
 * Whether someone may drag this job to another day or tech by hand: any job but a canceled
 * one (owner, 2026-10-18: "Any job with a date already set cannot be dragged around"). Plan
 * Route still leaves started and finished jobs where they are (lockReason).
 */
export function canMoveJob(status: string): boolean {
  return status !== "canceled";
}

/**
 * The status a job has once it is moved to a day: Scheduled for one that hasn't started and
 * for a skipped visit (a new day puts it back on), as it was for a started or finished one.
 */
export function statusAfterMove(status: string): string {
  return canUnschedule(status) || status === "skipped" ? "scheduled" : status;
}

/** Whether a job can go back to Needs a Time: only one that hasn't started. */
export function canUnschedule(status: string): boolean {
  return status === "scheduled" || status === "unscheduled";
}

/**
 * Why planning a day keeps this job's time, or null when it may move. A started or finished job
 * has happened; a time lock was promised; a two-tech job is in two routes, so moving it in one
 * moves the other tech too: Optimize moves one only when its new time also fits the other
 * tech's day (planTechDay, owner 2026-10-24), and Plan Week and Today's reorder leave it. A day
 * lock alone doesn't hold a time within the day, so it's not a reason here (Plan Week keeps it
 * on its day).
 */
export function lockReason(job: PlanJob): LockReason | null {
  if (job.status !== "scheduled" && job.status !== "unscheduled") return "started";
  const lock = jobLock(job);
  if (lock === "both") return "fixed";
  if (lock === "time") return "time";
  if (job.second_tech_id) return "two_techs";
  return null;
}

// ---------------------------------------------------------------------------
// Arrival windows (owner, 2026-12-17; docs/plans/arrival-windows.md)
// ---------------------------------------------------------------------------

/** How long a window may be, in minutes: Window's Length choices. */
export const WINDOW_LENGTHS = [60, 120, 180, 240] as const;

/** "1 hr", "2 hr": a Length segment. */
export function windowLengthLabel(min: number): string {
  return `${min / 60} hr`;
}

/** Whether a job has an arrival window: the customer was told "between … and …". */
export function hasWindow(job: Partial<Pick<Job, "arrival_from" | "arrival_to">>): boolean {
  return !!job.arrival_from && !!job.arrival_to;
}

/**
 * A job's window as minutes after midnight on its own day, or null without one. A window that
 * runs past midnight ends at 23:59.
 */
export function windowMinutes(
  job: Partial<Pick<Job, "arrival_from" | "arrival_to">>,
  timeZone: string,
): { fromMin: number; toMin: number } | null {
  if (!job.arrival_from || !job.arrival_to) return null;
  const from = Date.parse(job.arrival_from);
  const to = Date.parse(job.arrival_to);
  if (!(to > from)) return null;
  const fromMin = localMinutes(job.arrival_from, timeZone);
  return { fromMin, toMin: Math.min(fromMin + Math.round((to - from) / 60_000), 24 * 60 - 1) };
}

/** The columns a window starting at `time` ("09:00") on `date` for `lengthMin` sets. */
export function windowColumns(
  date: string,
  time: string,
  lengthMin: number,
  timeZone: string,
): { arrival_from: string; arrival_to: string } {
  const from = zonedTimeToIso(date, time, timeZone);
  return {
    arrival_from: from,
    arrival_to: new Date(Date.parse(from) + lengthMin * 60_000).toISOString(),
  };
}

/** The same window's clock times on another day, or nulls without one. */
export function windowOnDate(
  job: Partial<Pick<Job, "arrival_from" | "arrival_to">>,
  date: string,
  timeZone: string,
): { arrival_from: string | null; arrival_to: string | null } {
  const w = windowMinutes(job, timeZone);
  if (!w) return { arrival_from: null, arrival_to: null };
  return {
    arrival_from: zonedMinutesToIso(date, w.fromMin, timeZone),
    arrival_to: zonedMinutesToIso(date, w.toMin, timeZone),
  };
}

/** Where a job's window starts, as a time field holds it ("09:00"), or null without one. */
export function windowStartClock(
  job: Partial<Pick<Job, "arrival_from" | "arrival_to">>,
  timeZone: string,
): string | null {
  const w = windowMinutes(job, timeZone);
  return w ? minutesToClock(w.fromMin) : null;
}

/** A window's length in minutes (for the Length control), or null without one. */
export function windowLength(
  job: Partial<Pick<Job, "arrival_from" | "arrival_to">>,
): number | null {
  if (!job.arrival_from || !job.arrival_to) return null;
  const m = Math.round((Date.parse(job.arrival_to) - Date.parse(job.arrival_from)) / 60_000);
  return m > 0 ? m : null;
}

/** "9:00–11:00 AM", "11:30 AM–1:30 PM": a window, the AM or PM once when both ends share it. */
export function windowLabel(fromMin: number, toMin: number): string {
  const a = minutesLabel(fromMin);
  const b = minutesLabel(toMin);
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)}–${b}` : `${a}–${b}`;
}

/**
 * The time a schedule tile, Today card or job row shows: the window when the job has one
 * (window first: owner, 2026-12-17), else its planned time ("9:00 AM"), or null without a time.
 */
export function stopTimeLabel(
  job: Partial<Pick<Job, "scheduled_start" | "arrival_from" | "arrival_to">>,
  timeZone: string,
): string | null {
  const w = windowMinutes(job, timeZone);
  if (w) return windowLabel(w.fromMin, w.toMin);
  return job.scheduled_start ? minutesLabel(localMinutes(job.scheduled_start, timeZone)) : null;
}

/**
 * The job page's line for a job with a window: "Arrive 9:00–11:00 AM · planned 9:40 AM", or
 * null without one (the page shows its time as before).
 */
export function windowSummary(
  job: Partial<Pick<Job, "scheduled_start" | "arrival_from" | "arrival_to">>,
  timeZone: string,
): string | null {
  const w = windowMinutes(job, timeZone);
  if (!w) return null;
  const planned = job.scheduled_start
    ? ` · planned ${minutesLabel(localMinutes(job.scheduled_start, timeZone))}`
    : "";
  return `Arrive ${windowLabel(w.fromMin, w.toMin)}${planned}`;
}

/**
 * When a job is, for its page, Jobs rows and notifications: formatSchedule with the window in
 * place of the time ("9:00–11:00 AM" today, "Tue Oct 14, 9:00–11:00 AM" otherwise).
 */
export function jobScheduleLabel(
  job: Partial<Pick<Job, "scheduled_start" | "arrival_from" | "arrival_to">>,
  now: Date,
  timeZone: string,
): string {
  const when = formatSchedule(job.scheduled_start ?? null, now, timeZone);
  const w = windowMinutes(job, timeZone);
  if (!w || !job.scheduled_start) return when;
  // formatSchedule is "<time>" today, else "<day>, <time>".
  const comma = when.lastIndexOf(", ");
  const label = windowLabel(w.fromMin, w.toMin);
  return comma < 0 ? label : `${when.slice(0, comma)}, ${label}`;
}

/** "Planned 9:40 AM", under a window, or null for a job without one. */
export function plannedLabel(
  job: Partial<Pick<Job, "scheduled_start" | "arrival_from" | "arrival_to">>,
  timeZone: string,
): string | null {
  if (!hasWindow(job) || !job.scheduled_start) return null;
  return `Planned ${minutesLabel(localMinutes(job.scheduled_start, timeZone))}`;
}

/**
 * What saving Arrival changes on a scheduled job (the apps' Arrival sheet): the window starting at
 * `time` ("09:00") for `lengthMin` on the job's own day, or none (`window` null). A planned
 * arrival outside the new window moves to its start, keeping the job's length. Null when the job
 * has no day yet, or nothing changes.
 */
export function arrivalChange(
  job: Pick<Job, "id"> &
    Partial<Pick<Job, "scheduled_start" | "scheduled_end" | "arrival_from" | "arrival_to">>,
  window: { time: string; lengthMin: number } | null,
  timeZone: string,
): JobChange | null {
  if (!job.scheduled_start) return null;
  if (!window) {
    if (!hasWindow(job)) return null;
    return { id: job.id, arrival_from: null, arrival_to: null };
  }
  const date = localDate(new Date(job.scheduled_start), timeZone);
  const cols = windowColumns(date, window.time, window.lengthMin, timeZone);
  const change: JobChange = { id: job.id, ...cols };
  const start = Date.parse(job.scheduled_start);
  if (start < Date.parse(cols.arrival_from) || start > Date.parse(cols.arrival_to)) {
    const length = job.scheduled_end ? Date.parse(job.scheduled_end) - start : 0;
    change.scheduled_start = cols.arrival_from;
    change.scheduled_end = new Date(
      Date.parse(cols.arrival_from) + (length > 0 ? length : 60 * 60_000),
    ).toISOString();
  }
  const same =
    hasWindow(job) &&
    Date.parse(job.arrival_from!) === Date.parse(cols.arrival_from) &&
    Date.parse(job.arrival_to!) === Date.parse(cols.arrival_to) &&
    !change.scheduled_start;
  return same ? null : change;
}

/** Arrival's words on every platform (owner, 2026-12-17). */
export const ARRIVAL_WORDS = {
  label: "Arrival",
  exact: "Exact Time",
  window: "Window",
  length: "Length",
  start: "Window Starts",
  /** Under the controls when Window is picked before a start time. */
  pickStart: "Pick a start time.",
  /** Under the controls. */
  help: (window: { fromMin: number; toMin: number } | null) =>
    window
      ? `The customer is told ${windowLabel(window.fromMin, window.toMin)}. Optimize picks the arrival inside it, and the job stays on its day.`
      : "The customer is told an exact time.",
} as const;

/**
 * Whether a job's place in its day is the one someone gave it, not its time: a time-locked job
 * (Time or Both) moved by hand keeps its time and goes where it was put (owner, 2026-12-17:
 * "the time should stay the same and we optimize manually based on time booked with customer
 * and location"). A shared job is in two routes, so its time places it.
 */
function placedByHand(job: PlanJob): boolean {
  const lock = jobLock(job);
  return (lock === "time" || lock === "both") && job.route_order != null && !job.second_tech_id;
}

/**
 * A day's jobs in route order. Times decide it (they are what techs and customers see, and
 * someone may have changed one by hand); the saved place breaks ties, and jobs without a
 * time go last. A time-locked job keeps the place it was given (placedByHand): it goes before
 * the first other job saved later in the route (with no saved place, or shared, booked later).
 */
export function inRouteOrder<T extends PlanJob>(jobs: T[]): T[] {
  const time = (j: PlanJob) => Date.parse(j.scheduled_start ?? "") || Infinity;
  const byTime = (a: T, b: T) =>
    time(a) - time(b) ||
    (a.route_order ?? Infinity) - (b.route_order ?? Infinity) ||
    a.id.localeCompare(b.id);
  const rest = jobs.filter((j) => !placedByHand(j)).sort(byTime);
  const placed = jobs
    .filter(placedByHand)
    .sort((a, b) => a.route_order! - b.route_order! || byTime(a, b));
  const out: T[] = [];
  let i = 0;
  for (const p of placed) {
    while (i < rest.length) {
      const r = rest[i]!;
      // A shared job's saved place is its main tech's, so its time places it.
      const before =
        r.route_order != null && !r.second_tech_id
          ? r.route_order < p.route_order!
          : time(r) < time(p);
      if (!before) break;
      out.push(r);
      i++;
    }
    out.push(p);
  }
  return out.concat(rest.slice(i));
}

export interface PlannedStop extends RouteStop {
  movable: boolean;
  /** This tech is the job's main tech, so the job's route order is theirs to save. */
  own: boolean;
}

export function jobMinutes(job: PlanJob, settings: RoutingSettings): number {
  if (job.scheduled_start && job.scheduled_end) {
    const m = Math.round(
      (Date.parse(job.scheduled_end) - Date.parse(job.scheduled_start)) / 60_000,
    );
    if (m > 0 && m <= 24 * 60) return m;
  }
  return settings.jobMinutes;
}

/** A job as a stop in `techId`'s route. On today's route nothing moves before `nowMin`. */
export function stopFor(
  job: PlanJob,
  ctx: { timeZone: string; settings: RoutingSettings; techId: string; nowMin?: number | null },
): PlannedStop {
  const movable = lockReason(job) === null;
  // An arrival window (owner, 2026-12-17): the stop may start anywhere inside it.
  const w = movable ? windowMinutes(job, ctx.timeZone) : null;
  const now = movable ? (ctx.nowMin ?? null) : null;
  const stop: PlannedStop = {
    id: job.id,
    location: propertyLocation(job.property),
    durationMin: jobMinutes(job, ctx.settings),
    fixedStartMin:
      !movable && job.scheduled_start ? localMinutes(job.scheduled_start, ctx.timeZone) : null,
    earliestMin: w ? Math.max(w.fromMin, now ?? 0) : now,
    movable,
    own: job.assigned_user_id === ctx.techId,
  };
  if (w) stop.latestMin = w.toMin;
  return stop;
}

export interface JobUpdate {
  id: string;
  route_order: number;
  scheduled_start?: string;
  scheduled_end?: string;
}

/** The instant of `min` minutes after midnight on `date` in the zone (capped at 23:59). */
export function zonedMinutesToIso(date: string, min: number, timeZone: string): string {
  return zonedTimeToIso(date, minutesToClock(Math.min(Math.max(0, min), 24 * 60 - 1)), timeZone);
}

/**
 * Rows to save for a timed route: every stop of this tech's gets its place, and stops that
 * may move get the route's times. Locked stops keep their times.
 */
export function routeUpdates(
  date: string,
  timeZone: string,
  stops: PlannedStop[],
  route: TimedRoute,
): JobUpdate[] {
  const updates: JobUpdate[] = [];
  stops.forEach((s, i) => {
    if (!s.own) return;
    const t = route.stops[i]!;
    const u: JobUpdate = { id: s.id, route_order: i + 1 };
    if (s.movable) {
      u.scheduled_start = zonedMinutesToIso(date, t.startMin, timeZone);
      u.scheduled_end = new Date(
        Date.parse(u.scheduled_start) + s.durationMin * 60_000,
      ).toISOString();
    }
    updates.push(u);
  });
  return updates;
}

// ---------------------------------------------------------------------------
// A saved day, as the schedule shows it
// ---------------------------------------------------------------------------

export interface SavedStop {
  id: string;
  location: LatLng | null;
  /** Saved times, minutes after midnight (null when the job has no time). */
  startMin: number | null;
  endMin: number | null;
}

export interface DaySummary {
  /** Driving into each stop, from the shop or the stop before. */
  legs: number[];
  /** Minutes each stop is short of the drive from the stop before (0 = it fits). */
  short: number[];
  /** Driving for the whole day, back to the shop (or where it ends) included. */
  driveMin: number;
  backMin: number | null;
  overtimeMin: number;
  unlocated: number;
}

/**
 * Drive times and problems for a day as saved: the times the techs and customers have, not
 * a re-plan. A stop is short when the job before ends too late to drive there in time.
 */
export function daySummary(
  stops: SavedStop[],
  depot: LatLng | null,
  day: WorkDay,
  drive: (a: LatLng | null, b: LatLng | null) => number,
  /** Where the day ends when it isn't `depot` (startFor(…).end.at). */
  end?: LatLng | null,
): DaySummary {
  let at = depot;
  let prevEnd: number | null = null;
  let total = 0;
  const legs: number[] = [];
  const short: number[] = [];
  for (const s of stops) {
    const leg = drive(at, s.location);
    legs.push(leg);
    total += leg;
    short.push(prevEnd != null && s.startMin != null ? Math.max(0, prevEnd + leg - s.startMin) : 0);
    if (s.location) at = s.location;
    if (s.endMin != null) prevEnd = s.endMin;
  }
  const back = stops.length ? drive(at, end !== undefined ? end : depot) : 0;
  total += back;
  const backMin = prevEnd != null ? prevEnd + back : null;
  return {
    legs,
    short,
    driveMin: total,
    backMin,
    overtimeMin: backMin != null ? Math.max(0, backMin - day.endMin) : 0,
    unlocated: stops.filter((s) => !s.location).length,
  };
}
