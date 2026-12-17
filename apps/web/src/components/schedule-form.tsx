"use client";

import { useActionState, useCallback, useEffect, useRef, useState, useTransition } from "react";
import { scheduleJob } from "@/app/actions/jobs";
import { moveJob, type RouteResult } from "@/app/actions/routes";
import { Suggestions } from "./route-board";
import { useRescheduleRequest } from "./skip-events";
import { Sheet, useConfirm } from "./sheet";
import { JOB_LOCKS, JOB_LOCK_HELP, JOB_LOCK_LABELS, type JobLock } from "@leakbook/core";
import { LockIcon } from "./icons";
import { Segmented } from "./segmented";
import { ArrivalFields } from "./arrival-fields";
import { Button, Field, Notice, Select } from "./ui";
import { NO_CONNECTION, orOffline, whenOffline } from "@/lib/offline";

type ScheduleFormProps = Parameters<typeof ScheduleForm>[0];

/**
 * The job's schedule as an iOS grouped list (when, and a lock), with the form in a sheet: Change
 * Schedule opens it, and saving closes it and says so under the list.
 */
export function JobSchedule({
  when,
  planned,
  lock,
  ...form
}: Omit<ScheduleFormProps, "onSaved"> & {
  /** Already formatted on the server: the window in place of the time when it has one. */
  when: string | null;
  /** "Planned 9:40 AM", under a window (owner, 2026-12-17). */
  planned?: string | null;
  lock: JobLock;
}) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const close = useCallback(() => setOpen(false), []);
  // Reschedule on a skipped visit opens this sheet (skip-visit.tsx).
  useRescheduleRequest(() => {
    setDone(null);
    setOpen(true);
  });
  const row = "flex min-h-11 items-center gap-3 px-4 py-2.5";
  return (
    <div>
      <ul className="grouped">
        {/* The tech is under Assigned To, right above; Change Schedule still sets it. */}
        <li className={row}>
          <span className="flex-1">When</span>
          <span className="text-right text-text-muted">
            {when ?? "Not scheduled"}
            {planned ? <span className="block text-[0.9375rem]">{planned}</span> : null}
          </span>
        </li>
        {JOB_LOCK_LABELS[lock].tag ? (
          <li className={row}>
            <span className="flex-1">Lock</span>
            <span className="inline-flex items-center gap-1.5 text-right text-text-muted">
              <LockIcon className="size-4" />
              {JOB_LOCK_LABELS[lock].tag}
            </span>
          </li>
        ) : null}
        <li>
          <button
            type="button"
            onClick={() => {
              setDone(null);
              setOpen(true);
            }}
            className={`${row} w-full text-left text-link hover:bg-text/[0.03] active:bg-text/[0.06]`}
          >
            {when ? "Change Schedule" : "Schedule Job"}
          </button>
        </li>
      </ul>
      {done ? (
        <p role="status" className="mt-2 px-4 text-[0.9375rem] text-status-pass">
          {done}
        </p>
      ) : null}
      <Sheet open={open} onClose={close} title="Schedule">
        <ScheduleForm
          {...form}
          onSaved={(message) => {
            setDone(message);
            close();
          }}
        />
      </Sheet>
    </div>
  );
}

/**
 * Assign a tech and a time. Repairs from accepted quotes start here. Suggest Times fits the
 * job into the routes already planned; picking one schedules it there.
 */
function ScheduleForm({
  jobId,
  techs,
  defaults,
  canSuggest = true,
  allowNobody = true,
  onSaved,
}: {
  jobId: string;
  techs: { value: string; label: string }[];
  defaults: {
    tech: string;
    date: string;
    time: string;
    hours: string;
    lock?: JobLock;
    /** The arrival window's length in minutes, or null for an exact time. */
    window?: number | null;
  };
  canSuggest?: boolean;
  /** False for a tech who sees only their own jobs: unassigning would hide it from them. */
  allowNobody?: boolean;
  /** Called with the confirmation after a save or a picked suggestion, e.g. to close a sheet. */
  onSaved?: (message: string) => void;
}) {
  const [state, action, pending] = useActionState(orOffline(scheduleJob), {});
  const [picked, setPicked] = useState<RouteResult>({});
  const [placing, start] = useTransition();
  const [lock, setLock] = useState<JobLock>(defaults.lock ?? "none");
  const [time, setTime] = useState(defaults.time);
  const [confirmMove, confirmSheet] = useConfirm();
  /**
   * A picked suggestion. A shared job whose new time runs into its second tech's day isn't
   * saved yet (owner, 2026-10-24): an alert asks, and Move Anyway sends it again.
   */
  const place = (s: { techId: string; date: string; position: number }, anyway = false) =>
    start(async () => {
      const r = await whenOffline(
        moveJob({ job: jobId, tech: s.techId, date: s.date, index: s.position, anyway }),
        { error: NO_CONNECTION },
      );
      if (r.confirm && !anyway) {
        const ask = r.confirm;
        setTimeout(async () => {
          const ok = await confirmMove({
            title: ask.title,
            message: ask.message,
            confirmLabel: ask.action,
            alert: true,
          });
          if (ok) place(s, true);
        });
        return;
      }
      setPicked(r);
    });
  const saved = useRef(onSaved);
  useEffect(() => {
    saved.current = onSaved;
  });
  useEffect(() => {
    if (state.message && !state.error) saved.current?.(state.message);
  }, [state]);
  useEffect(() => {
    if (picked.message && !picked.error)
      saved.current?.([picked.message, picked.detail].filter(Boolean).join(" "));
  }, [picked]);
  return (
    <div className="space-y-4">
      {canSuggest ? (
        <div>
          <Suggestions target={{ job: jobId }} onPick={(s) => place(s)} />
          {confirmSheet}
          {placing ? <p role="status">Scheduling…</p> : null}
          {picked.error ? <Notice tone="error">{picked.error}</Notice> : null}
          {picked.message ? (
            <Notice tone="success">
              {picked.message}
              {picked.detail ? ` ${picked.detail}` : ""}
            </Notice>
          ) : null}
        </div>
      ) : null}
      <form action={action} className="space-y-3">
        <input type="hidden" name="job" value={jobId} />
        <Select
          label="Tech"
          name="tech"
          defaultValue={defaults.tech}
          options={allowNobody ? [{ value: "", label: "Nobody yet" }, ...techs] : techs}
        />
        {/* Date, start, and hours on one row, phones included. */}
        <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,1.45fr)_minmax(0,0.5fr)] gap-2 sm:gap-4 [&>*]:min-w-0">
          <Field
            label="Date"
            name="date"
            type="date"
            defaultValue={defaults.date}
            error={state.fields?.date}
          />
          <Field
            label="Start"
            name="time"
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            error={state.fields?.time}
          />
          <Field
            label="Hours"
            name="hours"
            inputMode="decimal"
            defaultValue={defaults.hours}
            error={state.fields?.hours}
          />
        </div>
        <ArrivalFields time={time} defaultLength={defaults.window ?? null} />
        {/* Locks (owner, 2026-10-20): what Optimize and Plan Week leave alone. */}
        <div>
          <Segmented
            label="Lock"
            name="lock"
            value={lock}
            options={JOB_LOCKS.map((l) => ({ value: l, label: JOB_LOCK_LABELS[l].segment }))}
            onChange={setLock}
            fit
            segmentClassName="min-h-11"
          />
          <p id="lock-help" aria-live="polite" className="mt-1.5 text-[0.9375rem] text-text-muted">
            {JOB_LOCK_HELP[lock]}
          </p>
        </div>
        {state.error ? <Notice tone="error">{state.error}</Notice> : null}
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save Schedule"}
          </Button>
          <span role="status" className="text-[0.9375rem] text-status-pass">
            {state.message}
          </span>
        </div>
      </form>
    </div>
  );
}
