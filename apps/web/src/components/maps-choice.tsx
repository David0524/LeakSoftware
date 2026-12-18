"use client";

import { useState } from "react";
import { MAPS_LABELS } from "@leakbook/core";
import { ROW_SELECT, UpDown } from "./ui";

type Choice = "auto" | "apple" | "google";

/**
 * Which app addresses open in, on this phone or computer: one row, like a Settings row.
 * Kept in a cookie for a year so /maps can send each tap straight to the right app.
 */
export function MapsChoice({ initial }: { initial: Choice }) {
  const [choice, setChoice] = useState<Choice>(initial);
  return (
    <label className="flex min-h-11 items-center justify-between gap-3">
      <span>{MAPS_LABELS.setting}</span>
      {/* The choice at the row's end, as iOS shows a pop-up button in a list. */}
      <span className="flex min-w-0 items-center gap-1.5">
        <select
          value={choice}
          onChange={(e) => {
            const v = e.target.value as Choice;
            setChoice(v);
            document.cookie = `lb_maps=${v}; path=/; max-age=31536000; samesite=lax`;
          }}
          className={ROW_SELECT}
        >
          <option value="auto">{MAPS_LABELS.automatic}</option>
          <option value="apple">{MAPS_LABELS.apple}</option>
          <option value="google">{MAPS_LABELS.google}</option>
        </select>
        <UpDown />
      </span>
    </label>
  );
}
