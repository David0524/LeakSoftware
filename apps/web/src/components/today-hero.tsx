"use client";

import Link from "next/link";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useOptimistic,
  useState,
  useTransition,
  type KeyboardEvent,
} from "react";
import {
  HERO_ACTION_LABELS,
  NOT_ON_MAP,
  directionsHref,
  heroActions,
  jobHasChecklist,
  checklistReady,
  COMPLETE_READY_LINE,
  heroDrive,
  heroTopLine,
  heroSegmentsSpoken,
  thenBackLine,
  todayHero,
  type HeroStop,
  type RouteStartLabel,
  type LatLng,
  type OnMyWayVia,
} from "@leakbook/core";
import { changeJobStatus } from "@/app/actions/inspection";
import { orOffline } from "@/lib/offline";
import {
  CleaningIcon,
  KeyIcon,
  MessageIcon,
  NoteIcon,
  PhoneIcon,
  PinIcon,
  WarningIcon,
} from "./icons";
import { OnMyWayMessage } from "./on-my-way";
import { TodayComplete } from "./today-complete";
import { DoLaterButton } from "./today-reorder";
import type { SendPrompt } from "./job-work";
import { saveFailed, useSetJobStatus } from "./instant";
import { showBanner } from "./top-banner";
import { cx, iconButtonClass } from "./ui";
import { useSwipe } from "./use-swipe";
import { markStop } from "@/app/actions/inspection";

/**
 * The stop the card was showing, kept while the tech opens a job and comes back (section 9:
 * "Coming back to Today keeps … the card's stop"); put away when the app comes back to the front.
 */
let remembered: { id: string; day: string } | null = null;

/** The stop on the card: what the card links to and what its buttons need. */
export interface HeroJob {
  id: string;
  typeLabel: string;
  customer: string;
  address: string;
  location: LatLng | null;
  notOnMap: boolean;
  phone: string | null;
  /** The customer's notes, then the pool's (either may be empty). */
  notes: string | null;
  /** Where Message goes: the company number's conversation, else the phone's own texts. */
  textHref: string | null;
  /**
   * No Call or blank text: a tech without Text and Call Customers (owner, 2026-11-23). On My
   * Way still goes out.
   */
  noContact?: boolean;
  driveMin: number | null;
  /** The business the customer knows for this job (2026-11-26); else On My Way's shop. */
  shop?: string;
  done: boolean;
  /** A maintenance visit (completing it completes the job). */
  maintenance: boolean;
  undo: "Reopen Visit" | "Mark Not Complete" | null;
  /** Asked before completing a visit whose report goes out by itself. */
  prompt: SendPrompt;
}

/** The moment's main button on the white card: filled blue, white text. */
const FILLED = "bg-primary text-on-primary hover:bg-primary/90";
/** Mark Complete until the checklist is done: tinted. */
const TINTED = "bg-link/10 text-link hover:bg-link/20";
/** Secondary text on the blue band: white at 92% is 4.8:1 on water blue (85% was 4.3:1). */
const SOFT = "text-white/92";
/** The card's buttons: 50 pt capsules that press in (none with Reduce Motion). */
const BUTTON =
  "inline-flex min-h-[3.125rem] w-full items-center justify-center rounded-full px-4 text-[1.0625rem] font-semibold transition active:scale-[0.96] active:opacity-85 motion-reduce:transform-none disabled:opacity-60";
const ROUND = iconButtonClass();

/** What the Message button needs to fill in On My Way (the shop, the tech, how texts go out). */
export interface HeroOnMyWay {
  tech: string;
  shop: string;
  windowMin: number;
  timeZone: string;
  via: OnMyWayVia;
  lineActive: boolean;
}

/**
 * Today's card for the stop the tech is on (owner, 2026-10-20; docs/plans/today-hero.md): the
 * Live Activity in the app, in its water blue. The name opens the job on a clean tap (a swipe
 * never opens it: useSwipe drops the click after a sideways drag); the address is plain text,
 * and Directions is its round button; the main button is the moment's (Start, Open Checklist).
 * Owners and admins looking at a tech's day get Call and Directions only.
 *
 * The card shows any stop (gestures.md section 1): swipe it, tap a segment of the bar, or use
 * the Left and Right arrow keys while it has focus; Back to Now returns to the stop the day is
 * on. It all happens here in the browser from the day's stops (core `todayHero`), with no trip to
 * the server, and the stop list below doesn't redraw.
 */
export function TodayHeroCard({
  stops,
  jobs,
  today,
  timeZone,
  wrapUp = null,
  mine,
  onMyWay,
  laterIds,
  endLabel = "shop",
}: {
  /** Where the day ends, for "Then: Back to the shop" on the last stop. */
  endLabel?: RouteStartLabel;
  /** The day's stops in route order, as core's rule reads them. */
  stops: HeroStop[];
  /** What the card links to and its buttons need, by stop. */
  jobs: Record<string, HeroJob>;
  today: string;
  timeZone: string;
  /**
   * The end-of-day line ("Today: 8 pools · 3 reports sent", core endOfDay) that fills the card
   * once every stop is done (owner, 2026-10-26).
   */
  wrapUp?: string | null;
  mine: boolean;
  onMyWay: HeroOnMyWay;
  /**
   * Stops Do Later can move, when the person viewing may change the order (owner, 2026-10-20;
   * docs/plans/today-reorder.md): Do Later shows on the card's stop in the Up next and On the
   * way moments, and for 5 seconds after it, "Moved." and Undo.
   */
  laterIds?: string[];
}) {
  // The day as it stands: browsing is put away when it changes (a stop started or completed,
  // a new day), and when the page comes back to the front.
  const day = useMemo(
    () => [today, ...stops.map((s) => `${s.id}:${s.status}:${s.stop_done_on ?? ""}`)].join("|"),
    [today, stops],
  );
  const [view, setView] = useState<{ id: string; day: string } | null>(() => remembered);
  useEffect(() => {
    remembered = view;
  }, [view]);
  const viewing = view?.day === day ? view.id : null;
  // Mark Complete on the card: a checkmark on the finished stop, then the next one slides in.
  const [check, setCheck] = useState<string | null>(null);
  useEffect(() => {
    if (!check) return;
    const t = setTimeout(() => setCheck(null), 1500);
    return () => clearTimeout(t);
  }, [check]);
  useEffect(() => {
    const back = () => {
      if (document.visibilityState !== "visible") return;
      setView(null);
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
  const hero = useMemo(
    () => todayHero({ stops, today, timeZone, viewing }),
    [stops, today, timeZone, viewing],
  );
  // Where the card is in the day; after the last stop when the day is done.
  const at = hero?.stopId ? stops.findIndex((s) => s.id === hero.stopId) : stops.length;
  const [said, setSaid] = useState("");
  const show = (i: number) => {
    const s = stops[i];
    if (!s || !hero) return;
    setView(s.id === hero.currentId ? null : { id: s.id, day });
    setSaid(`Stop ${i + 1} of ${stops.length}, ${s.customer}`);
  };
  const { area, content, arm } = useSwipe<HTMLElement>({
    page: hero?.stopId ?? "day-done",
    canPrev: at > 0,
    canNext: at < stops.length - 1,
    onPrev: () => show(at - 1),
    onNext: () => show(at + 1),
  });
  // The band's words and the white card's contents move together as the card turns: the
  // swipe moves the band's (content), and the card's follows it (mirror), while the band's
  // blue and the card's white stay put.
  const mirror = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const from = content.current;
    const to = mirror.current;
    if (!from || !to) return;
    const copy = () => {
      to.style.transition = from.style.transition;
      to.style.transform = from.style.transform;
      to.style.opacity = from.style.opacity;
    };
    const watch = new MutationObserver(copy);
    watch.observe(from, { attributes: true, attributeFilter: ["style"] });
    return () => watch.disconnect();
  });
  if (!hero) return null;

  const job = hero.stopId ? (jobs[hero.stopId] ?? null) : null;
  const c = hero.content;
  // A finished stop shows its undo (Reopen Visit, Mark Not Complete) and no Start (core).
  // The checklist all done: Mark Complete is the last thing, so it takes the row (owner,
  // 2026-10-22).
  const shown = stops.find((s) => s.id === hero.stopId);
  // A repair job has no checklist: on site, Mark Complete alone (owner, 2026-10-22).
  const actions = heroActions(
    hero.moment,
    mine,
    !!shown && checklistReady(shown.checklistDone, shown.checklistTotal),
    !shown || jobHasChecklist(shown.type),
  );
  const drive = job ? heroDrive(hero.moment, job.driveMin) : null;
  // "Up next" (the figure says "2 of 5"), or "At the pool · Stop 2 of 5"; no clock times
  // (gestures.md section 10). Under the name, "Leak detection · 14 min drive".
  const top = heroTopLine(hero);
  const kind = job ? [job.typeLabel, drive].filter(Boolean).join(" · ") : "";
  // Beside the round buttons: the stop after this one, or on the last stop where the day ends
  // (owner, 2026-12-13: it filled the empty space beside the buttons).
  const then = c.next ?? (job && hero.moment !== "done" ? thenBackLine(endLabel) : null);
  // Message, Call and Directions for the stop. Before the tech leaves, Message is On My Way,
  // filled in and editable (gestures.md section 2); an owner always gets a blank text.
  const contact =
    job && hero.moment !== "done" ? (
      <Contact
        job={job}
        message={
          actions.onMyWay && job.phone ? (
            <OnMyWayMessage
              {...onMyWay}
              shop={job.shop ?? onMyWay.shop}
              phone={job.phone}
              customer={job.customer}
              driveMin={job.driveMin ?? 0}
              jobId={job.id}
              className={ROUND}
            />
          ) : null
        }
      />
    ) : null;
  const startRow = actions.primary === "start_job" && !!job && !actions.complete;
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    const t = e.target as HTMLElement;
    if (t !== e.currentTarget && !t.closest("[data-hero-segments]")) return;
    e.preventDefault();
    show(Math.min(stops.length - 1, Math.max(0, at + step)));
  };
  return (
    <section
      ref={area}
      // The card takes focus so its arrow keys work (desktop); the bar's segments are buttons.
      tabIndex={0}
      aria-label={c.spoken}
      aria-roledescription="stops"
      onKeyDown={onKeyDown}
      className="relative mb-6 touch-manipulation outline-offset-2 focus-visible:outline-2 focus-visible:outline-link"
      data-testid="today-hero"
      data-today-hero
      // Its own swipe changes the stop; Whose Day's swipe around it leaves the card alone.
      data-no-swipe
      data-moment={hero.moment}
      data-browsing={hero.browsing || undefined}
    >
      <span role="status" className="sr-only">
        {said}
      </span>
      {/* The blue band (owner, 2026-12-13; docs/design/2026-12-13-today-header.md): the
          moment, the name, the type and the figure in white. On phones it runs the screen's
          width under the page's header, which sits on the same blue; wider, it's a rounded
          panel. Its lower 44 pt is under the white card. */}
      <div
        // data-today-stripes: two faint angled stripes (globals.css; owner, 2026-12-13: "bring
        // back the striped background", subtle). On phones they reach up behind the header too.
        data-today-stripes
        className="relative overflow-hidden rounded-[22px] bg-water px-5 pt-5 pb-16 text-white max-sm:-mx-4 max-sm:rounded-none max-sm:overflow-x-clip max-sm:overflow-y-visible max-sm:px-4 max-sm:pt-0 sm:px-6 sm:pt-6"
      >
        <div ref={content}>
          {/* The top: the moment and the stop count, the name (the card is about them), the
              type, and the figure, or Back to Now while the card shows another stop; one column
              at the largest text sizes. */}
          {/* A grid, so the figure reads across from the name and its label across from the
              type, each on the same baseline (owner, 2026-12-13: "clean up some of the text
              spacing at the top"); one column when the text is too large for two. */}
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 @max-[17rem]/today:grid-cols-1">
            <p className={cx("col-start-1 text-[0.9375rem] font-semibold", SOFT)}>{top}</p>
            {job ? (
              // The whole name in title case, one line where it fits (owner, 2026-12-13: the
              // split, capitals name "feels a little superhero like").
              <Link
                href={`/jobs/${job.id}`}
                className="col-start-1 mt-0.5 line-clamp-2 font-display text-[1.875rem] leading-tight font-bold underline-offset-4 hover:underline"
              >
                {job.customer}
              </Link>
            ) : null}
            {hero.browsing ? (
              <button
                type="button"
                onClick={() => {
                  setView(null);
                  const now = stops.findIndex((s) => s.id === hero.currentId);
                  setSaid(
                    now >= 0 ? `Stop ${now + 1} of ${stops.length}, ${stops[now]!.customer}` : "",
                  );
                }}
                className="row-span-2 inline-flex min-h-11 items-center self-center justify-self-end rounded-full bg-white/18 px-4 text-[0.9375rem] font-semibold text-white transition-colors hover:bg-white/28 active:bg-white/28 @max-[17rem]/today:justify-self-start"
              >
                Back to Now
              </button>
            ) : (
              <p
                key={c.figure}
                className="text-right font-display text-[1.75rem] leading-tight font-bold tabular-nums motion-safe:animate-[fade-in_0.3s_ease-out] @max-[17rem]/today:text-left"
              >
                {c.figure}
              </p>
            )}
            {kind ? (
              <p className={cx("col-start-1 mt-0.5 text-[0.9375rem]", SOFT)}>{kind}</p>
            ) : null}
            {!hero.browsing && c.figureLabel ? (
              <p
                className={cx(
                  "text-right text-[0.8125rem] @max-[17rem]/today:text-left",
                  kind ? null : "col-start-2",
                  SOFT,
                )}
              >
                {c.figureLabel}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      {/* The white card over the band's lower 44 pt: the details, the round buttons, the
          moment's buttons and the stop bar, on white. */}
      <div className="card relative -mt-11 overflow-hidden px-[1.125rem] pt-4 shadow-[0_6px_24px_rgb(18_38_58/0.10)] sm:mx-4">
        {check && check === hero.stopId ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 grid place-items-center bg-surface/85 motion-safe:animate-[fade-in_0.2s_ease-out] motion-reduce:hidden"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-16 text-link"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 12.5l4.5 4.5L19 7.5" pathLength={1} className="hero-check" />
            </svg>
          </span>
        ) : null}
        <div ref={mirror}>
          {hero.moment === "day_done" && wrapUp ? (
            <p className="text-[1.0625rem] font-medium" data-testid="hero-wrap-up">
              {/* Wraps between the parts, never inside one ("1 quote accepted"). */}
              {wrapUp.split(" · ").map((part, i) => (
                <span key={part}>
                  {i > 0 ? " · " : null}
                  <span className="inline-block">{part}</span>
                </span>
              ))}
            </p>
          ) : null}

          {job && hero.moment !== "done" ? (
            <ul className="space-y-1.5">
              {job.address ? (
                <Detail icon={<PinIcon className="size-[0.9375rem]" />}>
                  {/* Plain text: Directions is the round button below (owner, 2026-10-20: "The
                    address should no longer be clickable"). A warning symbol after it when the
                    map can't find it. */}
                  <span className="text-[1.0625rem] font-medium">{job.address}</span>
                  {job.notOnMap ? (
                    <span title={NOT_ON_MAP.title} className="ml-1.5 inline-flex align-[-0.1em]">
                      <WarningIcon className="size-[1.0625rem] text-status-warning" />
                      <span className="sr-only">{NOT_ON_MAP.title}</span>
                    </span>
                  ) : null}
                </Detail>
              ) : null}
              {c.access ? (
                <Detail icon={<KeyIcon className="size-[0.9375rem]" />}>
                  <span className="text-[0.9375rem] text-text-muted">{c.access}</span>
                </Detail>
              ) : null}
              {/* The filter and salt cell alerts (owner, 2026-10-20: "needs to be on the new
                Today tile"): icon and how soon, soonest first, read aloud with the cleaning's
                name. The first icon sits in the symbol column; overdue in the fail color. */}
              {c.cleanings.length ? (
                <Detail
                  icon={<CleaningIcon kind={c.cleanings[0]!.kind} className="size-[0.9375rem]" />}
                >
                  <ul
                    aria-label="Cleanings due"
                    className="flex flex-wrap items-center gap-x-3 gap-y-1"
                  >
                    {c.cleanings.map((b, i) => (
                      <li
                        key={i}
                        aria-label={b.spoken}
                        className={cx(
                          "inline-flex items-center gap-1.5 text-[0.9375rem] font-medium text-text-muted",
                          b.overdue && "font-semibold text-status-fail",
                        )}
                      >
                        {i > 0 ? (
                          <CleaningIcon kind={b.kind} className="size-[0.9375rem] shrink-0" />
                        ) : null}
                        <span aria-hidden="true">{b.label}</span>
                      </li>
                    ))}
                  </ul>
                </Detail>
              ) : null}
              {/* The customer's notes (owner, 2026-10-20: "you have to have customer notes
                there"), two lines at most; the job has the rest. */}
              {job.notes ? (
                <Detail icon={<NoteIcon className="size-[0.9375rem]" />}>
                  <span className="line-clamp-2 text-[0.9375rem] text-text-muted">{job.notes}</span>
                </Detail>
              ) : null}
            </ul>
          ) : null}

          {/* Before leaving and while driving, Start sits left of the round buttons on one row,
            under the next stop (owner, 2026-10-20: "Place 'Start Job' to the left of the three
            icons. Just to condense space"). On site, and for someone looking at a tech's day,
            the round buttons stay on the Next line. */}
          {startRow ? (
            <>
              {c.next ? (
                <p className="mt-3 border-t-[0.5px] border-separator pt-3 text-[0.9375rem] text-text-muted">
                  {c.next}
                </p>
              ) : null}
              {/* The round buttons go under Start when the text is too large for one row. */}
              <div
                className={cx(
                  "flex flex-wrap items-center gap-2",
                  c.next ? "mt-3" : "mt-3 border-t-[0.5px] border-separator pt-3",
                )}
                data-testid="hero-start-row"
              >
                {/* Fills the row on phones; a comfortable width, not the whole card, when wider. */}
                <div className="min-w-28 flex-1 sm:max-w-xs">
                  <Primary action="start_job" job={job!} inline />
                </div>
                {contact}
              </div>
            </>
          ) : (
            <>
              {then || contact ? (
                // The round buttons go under the Next line when the text is too large for one
                // row. A hairline above, under the details.
                <div
                  className={cx(
                    "flex flex-wrap items-center gap-3",
                    (job && hero.moment !== "done") || wrapUp
                      ? "mt-3 border-t-[0.5px] border-separator pt-3"
                      : null,
                  )}
                >
                  <p className="min-w-0 flex-[1_1_5rem] text-[0.9375rem] text-text-muted">{then}</p>
                  {contact}
                </div>
              ) : null}

              {/* One row, equal widths: style, not size, marks the main action (buttons.md);
                stacked when the text is too large for two side by side. */}
              {actions.ready && job && !job.done ? (
                <p className="mt-4 text-[0.9375rem] font-semibold" data-testid="hero-ready">
                  {COMPLETE_READY_LINE}
                </p>
              ) : null}
              {(actions.primary && job) ||
              ((actions.complete || actions.undo) && job && (!job.done || job.undo)) ? (
                <div
                  className={cx(
                    "flex flex-wrap gap-2.5 [&>*]:min-w-0 [&>*]:flex-[1_1_7rem]",
                    actions.ready && !job.done ? "mt-2.5" : "mt-4",
                  )}
                >
                  {actions.primary && job ? (
                    <div>
                      <Primary action={actions.primary} job={job} />
                    </div>
                  ) : null}
                  {(actions.complete || actions.undo) && job ? (
                    <TodayComplete
                      jobId={job.id}
                      customer={job.customer}
                      done={job.done}
                      maintenance={job.maintenance}
                      undo={job.undo}
                      prompt={job.prompt}
                      onCompleting={() => {
                        setCheck(job.id);
                        setView(null);
                        arm(1);
                      }}
                      onCompleted={() =>
                        showBanner({
                          message: `${job.customer} done`,
                          action: {
                            label: "Undo",
                            onAction: () => {
                              const form = new FormData();
                              form.set("job", job.id);
                              form.set("complete", "false");
                              void markStop({}, form).then((r) => {
                                if (r.error) showBanner({ tone: "error", message: r.error });
                              });
                            },
                          },
                        })
                      }
                      buttonClassName={cx(
                        BUTTON,
                        actions.ready
                          ? cx(FILLED, "motion-safe:animate-[ready-in_0.5s_ease-out]")
                          : TINTED,
                      )}
                    />
                  ) : null}
                </div>
              ) : null}
            </>
          )}

          {job && laterIds && (hero.moment === "ahead" || hero.moment === "driving") ? (
            <div className="mt-3 empty:hidden" data-no-swipe>
              <DoLaterButton
                jobId={job.id}
                customer={job.customer}
                show={laterIds.includes(job.id)}
              />
            </div>
          ) : null}
        </div>

        {/* One segment per stop: each goes to its stop. The bar keeps its thin look; each
            segment's tap area is 44 pt tall. Done in the pass green, the stop the day is on in
            water blue, the rest gray. */}
        <div
          className="mt-1 flex gap-1"
          role="group"
          aria-label={heroSegmentsSpoken(hero)}
          data-testid="hero-progress"
          data-hero-segments
        >
          {hero.segments.map((seg, i) => (
            <button
              key={stops[i]?.id ?? i}
              type="button"
              aria-label={`Stop ${i + 1} of ${stops.length}, ${stops[i]?.customer ?? ""}`}
              aria-current={i === at ? "step" : undefined}
              onClick={() => show(i)}
              className="group flex h-11 flex-1 items-center"
            >
              <span
                aria-hidden="true"
                className={cx(
                  "h-1 w-full rounded-full transition-colors",
                  seg === "done"
                    ? "bg-status-pass"
                    : seg === "current"
                      ? "bg-water"
                      : "bg-separator",
                  i === at && hero.browsing && "outline-2 outline-offset-2 outline-water/60",
                )}
              />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

/** A detail line: its symbol in a fixed column so the text lines up. */
function Detail({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <span aria-hidden="true" className="mt-[0.2rem] flex w-5 shrink-0 justify-center">
        {icon}
      </span>
      <div className="min-w-0">{children}</div>
    </li>
  );
}

/**
 * Message, Call and Directions as round buttons, each named for screen readers. `message`
 * replaces the blank text (On My Way, filled in, before the tech leaves).
 */
function Contact({ job, message }: { job: HeroJob; message?: React.ReactNode }) {
  return (
    <span className="flex max-w-full shrink-0 flex-wrap gap-2">
      {message ??
        (job.phone && job.textHref && !job.noContact ? (
          <a href={job.textHref} aria-label={`Text ${job.customer}`} className={ROUND}>
            <MessageIcon />
          </a>
        ) : null)}
      {job.phone && !job.noContact ? (
        <a href={`tel:${job.phone}`} aria-label={`Call ${job.customer}`} className={ROUND}>
          <PhoneIcon />
        </a>
      ) : null}
      {job.address ? (
        <a
          href={directionsHref({ address: job.address, location: job.location })}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Directions to ${job.customer}`}
          className={ROUND}
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 11l18-8-8 18-2-8z" />
          </svg>
        </a>
      ) : null}
    </span>
  );
}

function Primary({
  action,
  job,
  inline = false,
}: {
  action: "start_job" | "open_checklist";
  job: HeroJob;
  /** Beside the round buttons: their 44 pt height, so the row lines up. */
  inline?: boolean;
}) {
  const [, start] = useTransition();
  // Started at once (owner, 2026-10-22): the card offers the checklist while the save goes
  // through; a failed save puts Start Job back and says why in the top banner.
  const [started, setStarted] = useOptimistic(false);
  const setStatus = useSetJobStatus();
  const button = cx(BUTTON, FILLED, inline && "min-h-11");
  if (action === "open_checklist" || started)
    return (
      <Link href={`/jobs/${job.id}?tab=checklist`} className={button}>
        {HERO_ACTION_LABELS.open_checklist}
      </Link>
    );
  return (
    <button
      type="button"
      className={button}
      onClick={() =>
        start(async () => {
          setStarted(true);
          setStatus(job.id, "in_progress");
          const form = new FormData();
          form.set("job", job.id);
          form.set("to", "in_progress");
          const r = await orOffline(changeJobStatus)({}, form);
          if (r.error) saveFailed(r.error);
        })
      }
    >
      {HERO_ACTION_LABELS.start_job}
    </button>
  );
}
