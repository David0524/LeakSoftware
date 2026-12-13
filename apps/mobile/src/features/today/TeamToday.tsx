import { useFocusEffect } from "expo-router";
import { useCallback, useMemo } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import {
  daySummary,
  formatTime,
  jobMinutes,
  lastDoneLine,
  localMinutes,
  propertyLocation,
  startFor,
  stopDone,
  techDayProgress,
  workDay,
  type Company,
  type LatLng,
  type RoutingSettings,
  type TechDayProgress,
} from "@leakbook/core";
import { inRouteOrderViews, type JobView } from "../../data/jobs";
import { shopLocation, useMemberStarts } from "../../data/memberStarts";
import { useDriveTimes } from "../../data/schedule";
import { getServices } from "../../lib/services";
import { haptics } from "../../ui/haptics";
import { useMenu } from "../../ui/Select";
import { TechDot } from "../../ui/TechDot";
import { WebIcon } from "../../ui/WebIcon";
import { color, face, MAX_TEXT_SCALE, minTap, shape, space, tint } from "../../ui/theme";

/** How often the owner's Today brings teammates' changes down while it's showing. */
export const TEAM_SYNC_MS = 15_000;

export interface TeamPerson {
  value: string;
  label: string;
  dot: string | null;
}

export interface TeamTodayRow extends TeamPerson {
  day: TechDayProgress;
  lastDone: string | null;
}

/**
 * The owner's Team on Today (owner, 2026-10-22: "The owner sees techs' progress live"; docs/
 * design/2026-10-22-owner-live-today.md), as the website's: each person with stops today, in
 * Whose Day's order, with the day's ring, the stop they're on and the last one done (core
 * techDayProgress). Their drive times come from the same cache as Today's.
 */
export function useTeamToday({
  company,
  dayJobs,
  people,
  today,
  settings,
  enabled,
}: {
  company: Company;
  dayJobs: JobView[];
  people: TeamPerson[];
  today: string;
  settings: RoutingSettings;
  enabled: boolean;
}): TeamTodayRow[] {
  const tz = company.timezone;
  const starts = useMemberStarts(company.id);
  const shop = shopLocation(company);
  const days = useMemo(() => {
    if (!enabled) return [];
    return people
      .map((p) => {
        const stops = inRouteOrderViews(
          dayJobs.filter((j) => j.assigned_user_id === p.value || j.second_tech_id === p.value),
        );
        const where = startFor(p.value, starts, shop);
        return { person: p, stops, start: where.at, end: where.end.at };
      })
      .filter((d) => d.stops.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the shop's point by value
  }, [enabled, people, dayJobs, starts, shop?.lat, shop?.lng]);
  const points = useMemo(
    () =>
      days.flatMap((d) => [
        d.start,
        d.end,
        ...d.stops.map((j) => propertyLocation(j.property)),
      ]) as (LatLng | null)[],
    [days],
  );
  const { drive } = useDriveTimes(company.id, points);
  return useMemo(
    () =>
      days.map(({ person, stops, start, end }) => {
        const summary = daySummary(
          stops.map((j) => ({
            id: j.id,
            location: propertyLocation(j.property),
            startMin: j.scheduled_start ? localMinutes(j.scheduled_start, tz) : null,
            endMin: j.scheduled_end ? localMinutes(j.scheduled_end, tz) : null,
          })),
          start,
          workDay(settings),
          drive,
          end,
        );
        const day = techDayProgress(
          stops.map((j, i) => ({
            customer: j.customer?.name ?? "Customer",
            done: stopDone(j, today),
            durationMin: jobMinutes({ ...j, property: j.property ?? null }, settings),
            driveMin: summary.legs[i] ?? null,
            onSite: j.status === "in_progress",
            doneAt: j.stop_done_at ?? null,
          })),
        );
        const last = day.lastDone;
        return {
          ...person,
          day,
          lastDone: last
            ? lastDoneLine(last.customer, last.at ? formatTime(last.at, tz) : null)
            : null,
        };
      }),
    [days, drive, settings, today, tz],
  );
}

/**
 * While the owner's Today shows the team, the phone brings changes down every 15 seconds (it
 * otherwise syncs every minute), so a tech's Start or Mark Complete shows within seconds.
 */
export function useTeamSync(enabled: boolean) {
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      const t = setInterval(() => {
        if (AppState.currentState === "active") void getServices().sync.syncNow();
      }, TEAM_SYNC_MS);
      return () => clearInterval(t);
    }, [enabled]),
  );
}

/**
 * Whose Day without its own row (docs/design/2026-12-13-today-header.md section 3): one pill at
 * the trailing edge of Today's date row, level with the date and flush with the right margin
 * (owner, 2026-12-13; the weather has the title's row), the shown tech's dot, "Me" or their name, and a down
 * chevron. A 36 pt capsule in a 44 pt tap area, at most 176 wide (the name truncates): white at
 * 18% with white text on the water-blue band, the tinted fill with body text on the gray page.
 * It opens the techs in the Schedule's order, the names only, the shown one checked.
 */
export function WhoseDayPill({
  people,
  value,
  onChange,
  onBand,
}: {
  people: TeamPerson[];
  value: string;
  onChange: (id: string) => void;
  onBand: boolean;
}) {
  const menu = useMenu();
  const shown = people.find((p) => p.value === value) ?? people[0];
  const ink = onBand ? color.paper : color.text;
  return (
    <>
      <Pressable
        testID="whose-day"
        accessibilityRole="button"
        accessibilityLabel={`Whose day: ${shown?.label ?? "Me"}`}
        accessibilityHint="Shows another tech's day"
        onPress={() => {
          haptics.selection();
          menu.open({
            title: "Whose Day",
            items: people.map((p) => ({
              label: p.label,
              checked: p.value === value,
              onPress: () => {
                if (p.value === value) return;
                haptics.selection();
                onChange(p.value);
              },
            })),
          });
        }}
        style={styles.pillTap}
      >
        {({ pressed }) => (
          <View
            style={[
              styles.pill,
              {
                backgroundColor: onBand
                  ? tint(color.paper, pressed ? 0.28 : 0.18)
                  : pressed
                    ? color.tintedPressed
                    : color.tinted,
              },
            ]}
          >
            <TechDot tech={shown?.dot} ring={onBand ? color.paper : undefined} />
            <Text
              style={[styles.pillText, { color: ink }]}
              maxFontSizeMultiplier={MAX_TEXT_SCALE}
              numberOfLines={1}
            >
              {shown?.label ?? "Me"}
            </Text>
            <WebIcon name="chevronDown" size={16} color={ink} strokeWidth={2.4} />
          </View>
        )}
      </Pressable>
      {menu.element}
    </>
  );
}

const styles = StyleSheet.create({
  // 44 to tap, laid out 24 tall (under the date's 25.5 line) so the pill adds no height to the
  // date's row and the date sits as close to the title as without it (owner, 2026-12-13: the
  // spacing at the top "is a bit messy"); the 36 pt capsule overflows the row evenly.
  pillTap: {
    minHeight: minTap,
    marginVertical: -(minTap - 24) / 2,
    justifyContent: "center",
    flexShrink: 0,
    maxWidth: 176,
  },
  pill: {
    minHeight: 36,
    borderRadius: shape.pill,
    paddingLeft: space["3"],
    paddingRight: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  pillText: { ...face.semiBold, fontSize: 15, flexShrink: 1 },
});
