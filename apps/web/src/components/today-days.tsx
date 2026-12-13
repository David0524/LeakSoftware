"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { ContextMenu } from "./row-actions";
import { TechDot } from "./tech-dot";
import { TeamToday, type TeamRow } from "./team-today";
import { ReorderSlots } from "./today-reorder";
import { PageHeader, cx } from "./ui";

export interface TodayDay {
  /** The tech whose day it is. */
  id: string;
  /** In Whose Day: "Me" or the tech's name. */
  label: string;
  /** Their color: a dot before the name (owner, 2026-10-20). */
  color?: string | null;
  /** The page title: "Today" or "Today · Priya Shah". */
  title: string;
  content: ReactNode;
  /** Computers: Today's Map for this day, at the top of the right column. */
  map?: ReactNode;
  /**
   * The owner's Team row for this tech (owner, 2026-10-22: progress live): their ring, the stop
   * they're on and the last one done. Only for days with stops, on owners' and admins' Today.
   */
  team?: TeamRow;
  /** The signed-in person's own day. */
  mine?: boolean;
}

/**
 * Today's days, one per tech, for owners and admins. Every day comes with the page, so Whose
 * Day switches in the browser without a trip to the server. There is no sideways swipe between
 * days (owner, 2026-10-21: Today had "too many gestures"). The
 * address keeps ?tech= so a reload or a shared link opens the same day.
 *
 * On a computer (lg and up) the day takes the left half and a right column stays in view
 * beside it: the shown day's map, then `aside` (owner, 2026-10-21: "The desktop today page
 * looks awkwardly wide"). Phones and tablets keep one column, no wider than a reading width.
 */
export function TodayDays({
  days,
  initial,
  navAction,
  subtitle,
  weather,
  intro,
  aside,
}: {
  days: TodayDay[];
  initial: string;
  navAction?: ReactNode;
  /** The date, under the title; Whose Day sits at the end of its row. */
  subtitle: ReactNode;
  /** At the end of the title's row (owner, 2026-12-13). */
  weather?: ReactNode;
  /** Between the title and Whose Day (Getting Started). */
  intro?: ReactNode;
  /** Computers: under the map in the right column (Activity). */
  aside?: ReactNode;
}) {
  const [shown, setShown] = useState(initial);
  // Reorder's two places, filled by the day's content (ReorderToggle).
  const [navSlot, setNavSlot] = useState<HTMLElement | null>(null);
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null);
  const slots = useMemo(
    () => [navSlot, barSlot].filter((el): el is HTMLElement => el != null),
    [navSlot, barSlot],
  );
  const at = Math.max(
    0,
    days.findIndex((d) => d.id === shown),
  );
  const day = days[at]!;
  // The Team list shows once another tech has stops today (owner, 2026-10-22).
  const team = days.length > 1 && days.some((d) => d.team && !d.mine);
  const pick = (i: number) => {
    const d = days[i];
    if (!d) return;
    setShown(d.id);
    window.history.replaceState(null, "", `/today?tech=${d.id}`);
  };
  return (
    <div
      data-today
      className="@container/today max-w-2xl lg:grid lg:max-w-none lg:grid-cols-2 lg:items-start lg:gap-8"
    >
      <div className="min-w-0">
        {/* Phones: while the day has its card, the header sits on the card's blue band
            (globals.css, [data-today-band]; docs/design/2026-12-13-today-header.md). */}
        <div data-today-band>
          {/* Reorder's places (ReorderToggle fills them for the day shown): beside "+" in the
              phone's bar, at the end of the title row on computers. */}
          <PageHeader
            // Whose Day names the tech, so the title stays "Today" (owner, 2026-12-13).
            title={days.length > 1 ? "Today" : day.title}
            // The weather at the end of the title's row, and Whose Day at the end of the date's,
            // so the date and the pill sit level (owner, 2026-12-13). Techs have no pill.
            titleEnd={weather}
            subtitleEnd={
              days.length > 1 ? (
                <WhoseDay
                  days={days}
                  shown={day}
                  onPick={(id) => pick(days.findIndex((d) => d.id === id))}
                  // Computers with the Team list pick the day there instead (owner, 2026-10-22:
                  // "make the names on the right side the selector").
                  className={team ? "lg:hidden" : undefined}
                />
              ) : undefined
            }
            navAction={
              <span className="flex items-center gap-1">
                <span
                  ref={setNavSlot}
                  data-slot="nav"
                  data-testid="today-reorder"
                  className="contents"
                />
                {navAction}
              </span>
            }
            subtitle={subtitle}
            actions={
              <span
                ref={setBarSlot}
                data-slot="bar"
                data-testid="today-reorder"
                className="contents"
              />
            }
            // Phones keep Reorder in the bar, unless the bar is too narrow for it (zoom or text
            // at 200%): then it's at the end of the title row.
            actionsClassName="max-sm:hidden max-sm:@max-[13.5rem]/today:flex"
          />
          {intro}
        </div>
        {/* No page-wide swipe between techs' days: Whose Day is the way (owner, 2026-10-21:
            "too many gestures"). */}
        <ReorderSlots value={slots}>
          <div key={day.id}>{day.content}</div>
        </ReorderSlots>
      </div>
      {/* Under the desktop bar (3.5rem) and the page's top space, staying in view. */}
      <aside
        aria-label="Map and Activity"
        data-testid="today-side"
        // A hairline between the day and this column (owner, 2026-10-22: "We need some sort of
        // divider").
        className="sticky top-[5.5rem] hidden min-w-0 lg:block lg:border-l lg:border-separator lg:pl-8"
      >
        {team ? (
          <TeamToday
            days={days}
            shown={day.id}
            onPick={(id) => pick(days.findIndex((d) => d.id === id))}
            className="mb-6"
          />
        ) : null}
        <section aria-labelledby="today-map-title">
          <h2 id="today-map-title" className="mb-2 px-4 text-[0.8125rem] text-text-muted uppercase">
            Today’s Map
          </h2>
          <div key={day.id}>{day.map}</div>
        </section>
        {aside}
      </aside>
    </div>
  );
}

/**
 * Whose Day without a row of its own (owner, 2026-12-13: "change the horizontal name selector
 * so it doesn't take up vertical space"): one pill at the end of the title's row, the tech's dot,
 * name and a chevron, opening a menu of the techs with the shown one checked.
 */
function WhoseDay({
  days,
  shown,
  onPick,
  className,
}: {
  days: TodayDay[];
  shown: TodayDay;
  onPick: (id: string) => void;
  className?: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={at != null}
        aria-label={`Whose day: ${shown.label}`}
        data-testid="whose-day"
        data-whose-day
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt({ x: r.right, y: r.bottom + 4 });
        }}
        // 44 pt to tap, laid out 28 tall so the pill adds no height to the date's row (owner,
        // 2026-12-13: the spacing at the top "is a bit messy").
        className={cx("-my-2 inline-flex min-h-11 max-w-[11rem] items-center", className)}
      >
        <span className="inline-flex h-9 max-w-full min-w-0 items-center gap-2 rounded-full bg-fill px-3.5 text-[0.9375rem] font-semibold text-text">
          <TechDot color={shown.color} />
          <span className="truncate">{shown.label}</span>
          <svg
            viewBox="0 0 12 8"
            className="h-2 w-3 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m2 2 4 4 4-4" />
          </svg>
        </span>
      </button>
      {at ? (
        <ContextMenu
          title="Whose Day"
          hideTitle
          entries={days.map((d) => ({
            label: d.label,
            checked: d.id === shown.id,
            onSelect: () => onPick(d.id),
          }))}
          at={at}
          onClose={(refocus) => {
            setAt(null);
            if (refocus) button.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}
