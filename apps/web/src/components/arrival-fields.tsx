"use client";

import { useEffect, useRef, useState } from "react";
import { ARRIVAL_WORDS, WINDOW_LENGTHS, clockToMinutes, windowLengthLabel } from "@leakbook/core";
import { Segmented } from "./segmented";

/**
 * Arrival (owner, 2026-12-17; docs/plans/arrival-windows.md): an exact time, or a window the
 * customer is told that starts at the form's Start time. Posts `arrival` ("exact" | "window")
 * and `window` (its length in minutes). The same controls as the apps' Schedule and New Job.
 */
export function ArrivalFields({
  time,
  defaultLength,
}: {
  /**
   * The form's Start ("09:00"), for the line under the controls. Left out, it's read from the
   * form's `time` field as it changes (New Job's fields aren't controlled).
   */
  time?: string;
  /** The job's window length in minutes, or null for an exact time. */
  defaultLength: number | null;
}) {
  const [mode, setMode] = useState<"exact" | "window">(defaultLength ? "window" : "exact");
  const [length, setLength] = useState(
    String(
      defaultLength && (WINDOW_LENGTHS as readonly number[]).includes(defaultLength)
        ? defaultLength
        : 120,
    ),
  );
  const box = useRef<HTMLDivElement>(null);
  const [read, setRead] = useState("");
  useEffect(() => {
    if (time !== undefined) return;
    const form = box.current?.closest("form");
    if (!form) return;
    const update = () => {
      const el = form.elements.namedItem("time");
      setRead(el instanceof HTMLInputElement ? el.value : "");
    };
    update();
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    return () => {
      form.removeEventListener("input", update);
      form.removeEventListener("change", update);
    };
  }, [time]);
  const start = time ?? read;
  const fromMin = /^\d{2}:\d{2}$/.test(start) ? clockToMinutes(start) : null;
  const window =
    mode === "window" && fromMin !== null
      ? { fromMin, toMin: Math.min(fromMin + Number(length), 24 * 60 - 1) }
      : null;
  return (
    <div ref={box} className="space-y-3">
      <Segmented
        label={ARRIVAL_WORDS.label}
        name="arrival"
        value={mode}
        options={[
          { value: "exact", label: ARRIVAL_WORDS.exact },
          { value: "window", label: ARRIVAL_WORDS.window },
        ]}
        onChange={setMode}
        fit
        segmentClassName="min-h-11"
      />
      {mode === "window" ? (
        <Segmented
          label={ARRIVAL_WORDS.length}
          name="window"
          value={length}
          options={WINDOW_LENGTHS.map((m) => ({ value: String(m), label: windowLengthLabel(m) }))}
          onChange={setLength}
          fit
          segmentClassName="min-h-11"
        />
      ) : null}
      <p aria-live="polite" className="text-[0.9375rem] text-text-muted">
        {mode === "window" && !window ? ARRIVAL_WORDS.pickStart : ARRIVAL_WORDS.help(window)}
      </p>
    </div>
  );
}
