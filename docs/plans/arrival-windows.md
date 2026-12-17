# Arrival windows (2026-12-17)

The owner asked "Do we have time windows?" and chose to build them. Decisions are in `DECISIONS.md` (2026-12-17).

## Data
- `job.arrival_from`, `job.arrival_to` (timestamptz): both or neither, end after start, at most 12 hours (`20261022006500_arrival_windows.sql`). Synced and client-writable; `create_job` takes them.
- `scheduled_start` stays the planned arrival. A window is the promise; the planned start moves inside it.

## Rules (`packages/core/src/route-plan.ts`, `routing.ts`, `schedule-moves.ts`; Swift in `SundeckCore`)
- `RouteStop.latestMin`: starting after it is late (`timeRoute`), scored like a fixed time in the greedy pass. `stopFor` gives a movable windowed job `earliestMin = max(window start, now)` and `latestMin = window end`. A time lock wins over a window.
- `moveJobChange` carries the window's clock times to the new day (`windowOnDate`), clears it when taken off the schedule, and adds " It misses its X window." when the route can't reach it. `planDay` notes "N stops miss their arrival window".
- Plan Week never moves a windowed job to another day, and leaves waiting windowed jobs where they are.
- `arrivalChange(job, {time, lengthMin} | null)`: Job › Schedule › Arrival's save. A planned start outside the new window moves to its start, keeping the job's length.

## Screens (website, mobile website, Android, iPhone)
- Job › Schedule: When shows the window ("Tue, Dec 22, 9:00–11:00 AM") with "Planned 9:40 AM" under it; an Arrival row (Exact Time | Window, Window Starts, Length 1 hr–4 hr, help line) saves the window. The website puts the same controls in its Schedule form.
- New Job: Arrival and Length under Date/Start; the window starts at Start.
- Tiles, Today, Reorder, Jobs list, day map and the Move sheet's places show `stopTimeLabel` / `jobScheduleLabel`.
- On My Way keeps "about 10:45" (the planned arrival).
