import Link from "next/link";
import { Fragment, useId, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { JOB_STATUS_LABELS, friendlyError, type JobStatus } from "@leakbook/core";
import { NavBar } from "./nav-bar";

// Small, server-safe building blocks styled with the brand tokens (packages/tokens).

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

type ButtonKind = "primary" | "secondary" | "quiet" | "danger" | "onDark" | "accent";

// Pills (owner, 2026-10-13: "utilize more pills"), styled like iOS buttons (owner, 2026-10-14:
// "feel like Apple"): primary is the filled one, secondary and danger are tinted (a light fill
// of the text color, no outline), quiet is plain text.
const BUTTON: Record<ButtonKind, string> = {
  // Filled blue with white text, the same blue as links and tinted buttons, as on iOS
  // (owner, 2026-10-15; brand/BRAND.md).
  primary: "bg-primary text-on-primary hover:brightness-110 active:brightness-95",
  secondary: "bg-link/12 text-link hover:bg-link/18 active:bg-link/24",
  quiet: "text-link hover:bg-link/10",
  danger: "bg-status-fail/12 text-status-fail hover:bg-status-fail/18 active:bg-status-fail/24",
  // On the navy brand band (the home page hero).
  onDark: "border border-on-header text-on-header hover:bg-white/10",
  // The marketing site's Start Free Trial only (one per screenful): white text (owner,
  // 2026-10-23) on the brand's deep orange, which keeps white readable (4.8:1; white on the
  // logo's safety orange is 3.1:1, brand/BRAND.md).
  accent: "bg-safety-deep text-white hover:brightness-110 active:brightness-95",
};

export function buttonClass(kind: ButtonKind = "primary", extra?: string) {
  // A caller's own padding or text size replaces the default. Both would otherwise be in the
  // class list, and the stylesheet (not the list order) decides which wins.
  const pad = /(^|\s)px-/.test(extra ?? "") ? "" : "px-5";
  const size = /(^|\s)text-\[/.test(extra ?? "") ? "" : "text-[1.0625rem]";
  return cx(
    `inline-flex min-h-11 items-center justify-center gap-2 rounded-full ${pad} ${size} font-semibold transition-colors`,
    "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
    "disabled:cursor-not-allowed disabled:opacity-50",
    BUTTON[kind],
    extra,
  );
}

export function Button({
  kind = "primary",
  className,
  ...props
}: ComponentProps<"button"> & { kind?: ButtonKind }) {
  return <button {...props} className={buttonClass(kind, className)} />;
}

export function ButtonLink({
  kind = "primary",
  className,
  href,
  children,
}: {
  kind?: ButtonKind;
  className?: string;
  href: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={buttonClass(kind, className)}>
      {children}
    </Link>
  );
}

export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section {...props} className={cx("card p-5", className)} />;
}

/**
 * A segmented control's track and its segments (Segmented, the schedule's Day/Week/Month), as
 * on iOS: a gray track with the chosen segment on a raised white thumb.
 */
export const SEGMENT_TRACK =
  "inline-flex max-w-full flex-wrap gap-0.5 rounded-[1.5rem] bg-fill p-0.5";
export function segmentClass(active: boolean, extra?: string) {
  // As with buttons, a caller's own padding replaces the default (icon segments use px-0).
  const pad = /(^|\s)px-/.test(extra ?? "") ? "" : "px-4";
  return cx(
    // 32 pt segments in a 36 pt track (owner, 2026-10-25: "smaller"), as tall as iOS's own.
    `min-h-8 content-center rounded-full ${pad} text-center text-[0.9375rem] font-medium whitespace-nowrap transition-colors`,
    active
      ? "bg-thumb font-semibold text-text shadow-[0_3px_8px_rgb(0_0_0/0.12),0_3px_1px_rgb(0_0_0/0.04)]"
      : "text-text hover:bg-text/[0.05]",
    extra,
  );
}

/** A choice in a sideways row of pills (filters, whose day): tinted blue when chosen. */
export function pillClass(active: boolean, extra?: string) {
  return cx(
    // A 32 pt pill with 15 pt text (owner, 2026-10-25: Spotify's chip size) in a 44 pt tap
    // area: the clear 6 pt borders above and below are part of the target, the fill isn't.
    "inline-flex h-11 shrink-0 items-center rounded-full border-y-[6px] border-transparent bg-clip-padding px-3.5 text-[0.9375rem] font-medium whitespace-nowrap transition-colors",
    active ? "bg-link text-on-status" : "bg-fill text-text hover:bg-text/[0.1]",
    extra,
  );
}

/**
 * A round icon-only button or link (call, text, email, directions): 44 pt, tinted, and
 * always named for screen readers.
 */
export function iconButtonClass(extra?: string) {
  return cx(
    "inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-link/10 text-link transition-colors hover:bg-link/20",
    extra,
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
  actionsClassName,
  back,
  navAction,
  titleEnd,
  subtitleEnd,
}: {
  title: string;
  subtitle?: ReactNode;
  /** At the end of the large title's row, on every width (Today's weather). */
  titleEnd?: ReactNode;
  /** At the end of the subtitle's row, on every width (Today's Whose Day menu). */
  subtitleEnd?: ReactNode;
  actions?: ReactNode;
  /** For example "hidden sm:flex" when phones show the action elsewhere. */
  actionsClassName?: string;
  /** Where Back goes: "‹ Jobs" in the phone navigation bar, a link above the title when wider. */
  back?: { href: string; label: string };
  /** Phones: the page's main action at the right of the navigation bar (e.g. a "+"). */
  navAction?: ReactNode;
}) {
  const titleId = `title-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <>
      <NavBar title={title} titleId={titleId} back={back} action={navAction} />
      {back ? (
        <p className="mb-2 max-sm:hidden">
          <Link
            href={back.href}
            className="inline-flex min-h-11 items-center gap-1 text-link underline-offset-4 hover:underline"
          >
            ← {back.label}
          </Link>
        </p>
      ) : null}
      <div
        data-page-header
        className={cx(
          "mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 sm:mb-6",
          // Phones without Back: the title moves up into the navigation bar's row, beside the
          // "+" (owner, 2026-10-20), and the page rises with it. NavBar sets data-stacked when
          // a word of the title is too wide to fit there.
          !back && "max-sm:[&:not([data-stacked])]:-mt-11",
        )}
      >
        <div
          className={cx(
            "min-w-0",
            // Something at the end of the title's row: the rows span the column, so it sits
            // at the right edge on every width.
            titleEnd || subtitleEnd ? "flex-1" : null,
            !back && "max-sm:basis-full",
          )}
        >
          {/* Phones: the iOS large title (34 pt); it hands off to the bar as it scrolls. Beside
              the bar's action, it keeps clear of it (NavBar measures it into --nav-action) and
              wraps instead (one line is 42.5 tall, centered on the bar's 44 pt row). */}
          <TitleRow end={titleEnd}>
            <h1
              id={titleId}
              className={cx(
                "font-display text-[2.125rem] leading-tight font-extrabold sm:text-3xl",
                !back &&
                  (navAction
                    ? "max-sm:pr-[var(--nav-action,2.75rem)]"
                    : "max-sm:pr-[var(--nav-action,0px)]"),
              )}
            >
              {back
                ? title
                : // One span a word, so NavBar can tell whether the widest one fits beside the "+".
                  title.split(" ").map((word, i) => (
                    <Fragment key={i}>
                      {i ? " " : null}
                      <span>{word}</span>
                    </Fragment>
                  ))}
            </h1>
          </TitleRow>
          {subtitle && subtitleEnd ? (
            // Wraps (the end under the date) when large text leaves no room beside it.
            <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-3 text-text-muted">
              <div className="max-w-full">{subtitle}</div>
              <div className="shrink-0">{subtitleEnd}</div>
            </div>
          ) : subtitle ? (
            <div className="mt-1 text-text-muted">{subtitle}</div>
          ) : null}
        </div>
        {/* empty:hidden: an action component that renders nothing adds no blank row on phones. */}
        {actions ? (
          <div className={cx("flex flex-wrap gap-3 empty:hidden", actionsClassName)}>{actions}</div>
        ) : null}
      </div>
    </>
  );
}

/** The large title alone, or with something at the end of its row (`PageHeader`'s titleEnd). */
function TitleRow({ end, children }: { end?: ReactNode; children: ReactNode }) {
  if (!end) return <>{children}</>;
  return (
    // Wraps (the end under the title) when large text leaves no room beside it.
    <div className="flex flex-wrap items-center justify-between gap-x-3">
      {children}
      {/* pt-1: centered on the title's letters, not its line box (which holds the descenders). */}
      <div className="shrink-0 pt-1">{end}</div>
    </div>
  );
}

/** A grouped section's header, as iOS draws them: small, gray, above the group. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="mb-2 font-sans text-[0.8125rem] font-normal tracking-normal text-text-muted uppercase">
      {children}
    </h2>
  );
}

// Fields are iOS inset grouped rows at every width (owner, 2026-12-18: "These text boxes don't
// feel very iOS/Swift. Across the site"): a white card on the gray page, the label on the left,
// the value filling the rest, hairlines between rows, no outlined boxes. A field outside a
// FieldGroup is a one-row card. A loose input (search, a filter) is a filled gray field, as
// iOS draws its search field.
export const INPUT =
  "block w-full min-h-11 rounded-[10px] bg-fill px-3 py-2 text-text " +
  "placeholder:text-placeholder focus:outline-3 focus:outline-offset-1 focus:outline-focus " +
  "aria-[invalid=true]:outline-2 aria-[invalid=true]:outline-status-fail";

/** Date and time pickers in a row: a gray pill at the row's end, as iOS's compact DatePicker. */
const PICKER_TYPES = new Set(["date", "time", "datetime-local", "month", "week"]);
const PICKER =
  "ml-auto w-auto min-h-11 shrink-0 rounded-lg bg-fill px-3 text-text tabular-nums " +
  "focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus " +
  "aria-[invalid=true]:outline-2 aria-[invalid=true]:outline-status-fail";

/** Text in a row: no box; the row is the field. */
const ROW_INPUT =
  "block min-h-11 w-full min-w-0 flex-1 truncate rounded-md bg-transparent text-text " +
  "placeholder:text-placeholder disabled:text-text-muted focus-visible:outline-offset-0";

/** iOS's chevron.up.chevron.down, after a picker's value. */
export function UpDown() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 10 16"
      className="pointer-events-none h-4 w-2.5 shrink-0 text-text-muted"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M1.5 6 5 2.5 8.5 6M1.5 10 5 13.5 8.5 10" />
    </svg>
  );
}

/** A bare select at a row's end: the chosen value in gray, no box (GroupedSelect's look). */
export const ROW_SELECT =
  "min-h-11 min-w-0 cursor-pointer appearance-none truncate rounded-md bg-transparent " +
  "text-right text-text-muted [text-align-last:right] focus-visible:outline-offset-0";

/** A long label goes above its value in the row instead of beside it. */
const LONG_LABEL = 18;

export function Field({
  label,
  hint,
  error,
  className,
  tone,
  ...input
}: ComponentProps<"input"> & {
  label: string;
  hint?: string;
  error?: string;
  tone?: "card" | "inset";
}) {
  return (
    <FieldGroup className={className} tone={tone}>
      <GroupedField {...input} label={label} hint={hint} error={error} />
    </FieldGroup>
  );
}

/**
 * A form's fields: one iOS inset grouped card, each a row with its label on the left and the
 * value filling the rest (labelWidth lines the values up; without it each label takes its
 * own width).
 */
export function FieldGroup({
  labelWidth,
  tone = "card",
  className,
  children,
}: {
  labelWidth?: string;
  /** "inset": inside a white card, the white group sits in a gray well so it still shows. */
  tone?: "card" | "inset";
  className?: string;
  children: ReactNode;
}) {
  const group = (
    <div
      style={labelWidth ? ({ "--label-w": labelWidth } as CSSProperties) : undefined}
      className={cx("overflow-hidden rounded-xl bg-surface pl-4", tone === "card" && className)}
    >
      {children}
    </div>
  );
  return tone === "inset" ? <div className={cx("well p-3", className)}>{group}</div> : group;
}

/** One row of a FieldGroup, with a hairline above it that starts where the text does. */
export const GROUP_ROW = "pr-4 not-first:border-t-[0.5px] not-first:border-separator";

/** A field's hint or error, under it in its row. */
export function FieldNote({ id, hint, error }: { id: string; hint?: string; error?: string }) {
  return error || hint ? (
    <p
      id={`${id}-note`}
      className={cx("pb-2.5 text-[0.9375rem]", error ? "text-status-fail" : "text-text-muted")}
    >
      {error ?? hint}
    </p>
  ) : null;
}

/** The label and value side by side (or the label above, `stacked`). */
function rowLayout(stacked: boolean) {
  return stacked
    ? "flex flex-col pt-2.5"
    : // Narrower than 280px (a phone zoomed to 200%), the label goes above, as in PasswordField.
      "flex min-h-11 items-center gap-3 max-[280px]:flex-col max-[280px]:items-stretch max-[280px]:gap-0 max-[280px]:pt-2.5";
}

const ROW_LABEL = "block shrink-0 w-(--label-w) max-[280px]:w-auto";

/**
 * One field in a FieldGroup. Its hint or error sits under it, in the row. `stacked` puts a long
 * label above the field. className goes on the row (grid spans).
 */
export function GroupedField({
  label,
  hint,
  error,
  stacked: stackedProp,
  labelHidden = false,
  labelInside = false,
  className,
  ...input
}: ComponentProps<"input"> & {
  label: string;
  hint?: string;
  error?: string;
  stacked?: boolean;
  /** Only for screen readers: the field's placeholder and the row above say what it is. */
  labelHidden?: boolean;
  /**
   * The label is the gray hint inside the field, gone once you type, as in iOS Calendar's New
   * Event (owner, 2026-11-27). For forms that make something new and for signing in; settings
   * keep their labels.
   */
  labelInside?: boolean;
}) {
  const auto = useId();
  const id = input.id ?? `${input.name ?? "field"}-${auto}`;
  const picker = PICKER_TYPES.has(String(input.type ?? ""));
  // A long label goes above its value unless the form says otherwise.
  // Automatic only on phones; wider rows have room for the label beside the value.
  const autoStack = stackedProp === undefined && !labelHidden && label.length > LONG_LABEL;
  // Stacking is for phones (as before rows were used everywhere); wider rows keep it beside.
  const stacked = stackedProp === true || autoStack;
  // Numbers sit at the row's end, as iOS shows a value (Hours 2, Price 649.00).
  const numeric =
    input.type === "number" || input.inputMode === "decimal" || input.inputMode === "numeric";
  const inside = labelInside && !labelHidden && !stacked && !picker;
  return (
    <div className={cx(GROUP_ROW, picker && "py-1", className)}>
      <div
        className={
          stacked && !picker
            ? cx(rowLayout(true), "sm:min-h-11 sm:flex-row sm:items-center sm:gap-3 sm:pt-0")
            : rowLayout(false)
        }
      >
        <label
          htmlFor={id}
          className={cx(
            labelHidden || inside ? "sr-only" : ROW_LABEL,
            stacked && !picker && "max-sm:w-auto",
            picker && "flex-1",
          )}
        >
          {label}
        </label>
        <input
          {...input}
          id={id}
          placeholder={inside ? label : input.placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-note` : undefined}
          className={
            picker
              ? PICKER
              : cx(
                  ROW_INPUT,
                  numeric && (stacked ? "sm:text-right" : "text-right"),
                  numeric && "tabular-nums",
                )
          }
        />
      </div>
      <FieldNote id={String(id)} hint={hint} error={error} />
    </div>
  );
}

/** A choice in a FieldGroup: the label on the left, the chosen value on the right. */
export function GroupedSelect({
  label,
  hint,
  error,
  options,
  stacked = false,
  className,
  ...select
}: ComponentProps<"select"> & {
  label: string;
  hint?: string;
  error?: string;
  options: { value: string; label: string }[];
  /** A long label above the choice, the choice then on the left. */
  stacked?: boolean;
}) {
  const auto = useId();
  const id = select.id ?? `${select.name ?? "field"}-${auto}`;
  return (
    <div className={cx(GROUP_ROW, className)}>
      <div
        className={
          stacked
            ? cx(rowLayout(true), "sm:min-h-11 sm:flex-row sm:items-center sm:gap-3 sm:pt-0")
            : rowLayout(false)
        }
      >
        <label htmlFor={id} className={cx(ROW_LABEL, stacked && "max-sm:w-auto")}>
          {label}
        </label>
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <select
            {...select}
            id={id}
            aria-invalid={error ? true : undefined}
            aria-describedby={error || hint ? `${id}-note` : undefined}
            className={cx(
              "block min-h-11 w-full min-w-0 flex-1 cursor-pointer appearance-none truncate rounded-md bg-transparent",
              "focus-visible:outline-offset-0",
              stacked
                ? "max-sm:text-link sm:text-right sm:text-text-muted sm:[text-align-last:right]"
                : "text-right text-text-muted [text-align-last:right]",
            )}
          >
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <UpDown />
        </div>
      </div>
      <FieldNote id={String(id)} hint={hint} error={error} />
    </div>
  );
}

/** Longer text in a FieldGroup: the label above, the text below it, in one row. */
export function GroupedTextArea({
  label,
  hint,
  error,
  labelHidden = false,
  className,
  ...input
}: ComponentProps<"textarea"> & {
  label: string;
  hint?: string;
  error?: string;
  /** Only for screen readers: the placeholder says what it is. */
  labelHidden?: boolean;
}) {
  const auto = useId();
  const id = input.id ?? `${input.name ?? "field"}-${auto}`;
  return (
    <div className={cx(GROUP_ROW, "pt-2.5", className)}>
      <label htmlFor={id} className={labelHidden ? "sr-only" : "block"}>
        {label}
      </label>
      <textarea
        {...input}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-note` : undefined}
        className={cx(
          "block min-h-24 w-full rounded-md bg-transparent py-2 text-text placeholder:text-placeholder",
          "focus-visible:outline-offset-0",
        )}
      />
      <FieldNote id={String(id)} hint={hint} error={error} />
    </div>
  );
}

/** A switch as a row of a FieldGroup (switches belong in list rows: toggles.md). */
export function GroupedSwitch({
  hint,
  className,
  ...input
}: ComponentProps<"input"> & { label: string; hint?: string }) {
  return (
    <div className={cx(GROUP_ROW, className)}>
      <Checkbox {...input} />
      {hint ? <p className="pb-2.5 text-[0.9375rem] text-text-muted">{hint}</p> : null}
    </div>
  );
}

export function TextArea({
  label,
  hint,
  error,
  className,
  tone,
  ...input
}: ComponentProps<"textarea"> & {
  label: string;
  hint?: string;
  error?: string;
  tone?: "card" | "inset";
}) {
  return (
    <FieldGroup className={className} tone={tone}>
      <GroupedTextArea {...input} label={label} hint={hint} error={error} />
    </FieldGroup>
  );
}

export function Select({
  label,
  hint,
  error,
  options,
  className,
  tone,
  stacked,
  ...select
}: ComponentProps<"select"> & {
  label: string;
  hint?: string;
  error?: string;
  options: { value: string; label: string }[];
  tone?: "card" | "inset";
  /** The label above the choice (a long label). */
  stacked?: boolean;
}) {
  return (
    <FieldGroup className={className} tone={tone}>
      <GroupedSelect
        {...select}
        label={label}
        hint={hint}
        error={error}
        options={options}
        stacked={stacked}
      />
    </FieldGroup>
  );
}

/**
 * An on/off choice as an iOS switch: the label on the left, the switch on the right. It is
 * still a checkbox underneath (forms post it the same way); screen readers hear a switch.
 */
export function Checkbox({ label, ...input }: ComponentProps<"input"> & { label: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
      <span>{label}</span>
      <input {...input} type="checkbox" role="switch" className="ios-switch" />
    </label>
  );
}

/**
 * One of a tap-all-that-apply list: a pill that fills when on. A real checkbox underneath, so
 * forms, keyboards and screen readers treat it as one.
 */
export function ChipToggle({ label, ...input }: ComponentProps<"input"> & { label: string }) {
  return (
    <label className="relative inline-flex cursor-pointer">
      <input {...input} type="checkbox" className="peer sr-only" />
      <span className="inline-flex min-h-11 items-center rounded-full bg-fill px-4 font-medium transition-colors peer-checked:bg-link peer-checked:text-on-status peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus hover:bg-text/[0.1] peer-checked:hover:bg-link">
        {label}
      </span>
    </label>
  );
}

export function Notice({
  tone = "info",
  children,
}: {
  tone?: "info" | "warning" | "error" | "success";
  children: ReactNode;
}) {
  const style = {
    info: "bg-status-info/10 before:bg-status-info",
    warning: "bg-status-warning/10 before:bg-status-warning",
    error: "bg-status-fail/10 before:bg-status-fail",
    success: "bg-status-pass/10 before:bg-status-pass",
  }[tone];
  const shown =
    tone === "error" && typeof children === "string" ? friendlyError(children) : children;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cx(
        "relative rounded-2xl py-3 pr-4 pl-6 before:absolute before:inset-y-3 before:left-2.5 before:w-1 before:rounded-full",
        style,
      )}
    >
      {shown}
    </div>
  );
}

const STATUS_STYLE: Record<JobStatus, string> = {
  unscheduled: "bg-status-excluded",
  scheduled: "bg-text",
  in_progress: "bg-status-info",
  report_sent: "bg-status-info",
  quote_sent: "bg-status-info",
  quote_accepted: "bg-status-warning",
  invoiced: "bg-status-warning",
  paid: "bg-status-pass",
  canceled: "bg-status-excluded",
  done: "bg-status-pass",
  skipped: "bg-status-warning",
  quote: "bg-status-excluded",
};

/** A small status label. Fill colors come from the status tokens; text uses on-status. */
export function Chip({ label, className }: { label: string; className: string }) {
  return (
    <span
      className={cx(
        "inline-block rounded-full px-2.5 py-0.5 text-[0.8125rem] font-semibold whitespace-nowrap text-on-status",
        className,
      )}
    >
      {label}
    </span>
  );
}

export function StatusBadge({ status }: { status: JobStatus }) {
  return <Chip label={JOB_STATUS_LABELS[status]} className={STATUS_STYLE[status]} />;
}

/**
 * An iOS inset grouped list: rows on one rounded white block, separated by hairlines that
 * start where the text does. Use with Row.
 */
export function Grouped({
  title,
  footer,
  className,
  children,
}: {
  title?: ReactNode;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={className}>
      {title ? <SectionTitle>{title}</SectionTitle> : null}
      <ul className="grouped">{children}</ul>
      {footer ? <p className="mt-2 px-4 text-[0.8125rem] text-text-muted">{footer}</p> : null}
    </section>
  );
}

/**
 * One row in a Grouped list: a label (and optional detail) on the left, a value on the right,
 * and a chevron when it opens something.
 */
export function Row({
  className,
  ...props
}: RowContentProps & {
  className?: string;
}) {
  return (
    <li className={className}>
      <RowContent {...props} />
    </li>
  );
}

export interface RowContentProps {
  label?: ReactNode;
  detail?: ReactNode;
  value?: ReactNode;
  href?: string;
  icon?: ReactNode;
  /** Free-form content instead of label/value. */
  children?: ReactNode;
}

/**
 * A grouped row's content, without its `li`: for rows a list wraps in its swipe actions and
 * menu (RowActions as="li").
 */
export function RowContent({ label, detail, value, href, icon, children }: RowContentProps) {
  const inner = (
    <>
      {icon ? <span className="shrink-0">{icon}</span> : null}
      {children ?? (
        <span className="min-w-0 flex-1">
          <span className="block">{label}</span>
          {detail ? <span className="block text-[0.9375rem] text-text-muted">{detail}</span> : null}
        </span>
      )}
      {value != null ? <span className="shrink-0 text-right text-text-muted">{value}</span> : null}
      {href ? (
        <span aria-hidden="true" className="shrink-0 text-xl leading-none text-text-muted/70">
          ›
        </span>
      ) : null}
    </>
  );
  const row = "flex min-h-11 items-center gap-3 px-4 py-2.5";
  return href ? (
    <Link href={href} className={cx(row, "active:bg-text/[0.06] hover:bg-text/[0.03]")}>
      {inner}
    </Link>
  ) : (
    <div className={row}>{inner}</div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-text/[0.04] p-6 text-center text-text-muted">{children}</p>;
}
