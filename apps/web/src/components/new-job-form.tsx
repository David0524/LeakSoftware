"use client";

import { useEffect, useRef, useState } from "react";
import {
  POOL_TYPE_LABELS,
  clockToMinutes,
  minutesLabel,
  minutesToClock,
  intakeQuestionsFor,
  newJobTypes,
  type IntakeQuestion,
  type JobType,
  type PoolType,
  type DiagramShape,
  type Services,
  INVOICE_DAYS,
  PLAN_INVOICE_DAY_FOOTER,
  ordinalDay,
  planInvoiceDayLabel,
  OK_TO_TEXT,
  OK_TO_TEXT_HINT,
  businessChoices,
  hasSecondBusiness,
  jobBusiness,
  type BusinessCompany,
} from "@leakbook/core";
import { createJobAction } from "@/app/actions/jobs";
import { NewJobRepairs } from "./job-repairs";
import { AddressField } from "./address-field";
import {
  SField,
  SSelect,
  SSwitch,
  STextArea,
  SettingsFields,
  SettingsForm,
} from "./settings-forms";
import { Suggestions } from "./route-board";
import type { RepeatChoice } from "@/lib/plan-repeat";
import { PlanRepeat } from "./plan-repeat";
import { Draft } from "./draft-keeper";
import { ArrivalFields } from "./arrival-fields";
import { Segmented } from "./segmented";
import { BusinessField } from "./business-popup";
import { MoreDetails } from "./more-details";
import { ShapePicker } from "./shape-picker";
import { ChipToggle, cx, SectionTitle } from "./ui";

interface CustomerOption {
  id: string;
  name: string;
  detail: string;
  pools: {
    id: string;
    label: string;
    gallons?: number | null;
    /** The tech and start time most of its last jobs share (core usualVisit). */
    usual?: { techId: string | null; time: string | null };
  }[];
}

/**
 * A group of fields, as iOS forms draw them: a small gray header over a rounded block, and an
 * optional footer under it. New Quote uses it too.
 */
export function Section({
  title,
  footer,
  children,
}: {
  title: string;
  footer?: string;
  children: React.ReactNode;
}) {
  const id = `section-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="pt-3">
      <SectionTitle>
        <span id={id}>{title}</span>
      </SectionTitle>
      <div className="space-y-4 card p-4">{children}</div>
      {footer ? <p className="mt-2 px-4 text-[0.8125rem] text-text-muted">{footer}</p> : null}
    </section>
  );
}

/**
 * Grouped rows (a FieldGroup or SettingsFields) inside a Section's card fill its width, so their
 * text lines up with the card's other content (owner, 2026-12-18: fields are iOS grouped rows
 * at every width). IN_CARD_END for a group at the card's end, filling it to the bottom.
 */
export const IN_CARD = "-mx-4";
export const IN_CARD_END = "-mx-4 -mb-4";
/** Text fields with their names inside them (SettingsFields labelInside), ending the card. */
export const HINT_FIELDS = IN_CARD_END;
/** An address the same way: Street, City, State, ZIP as rows. */
export const HINT_ADDRESS = IN_CARD_END;

/** The pool's gallons, saved on the pool (owner, 2026-10-19: it replaced "Size of the pool"). */
function GallonsField({ known }: { known: number | null }) {
  const [value, setValue] = useState(known ? known.toLocaleString("en-US") : "");
  return (
    <SField
      label="Gallons (optional)"
      name="approx_gallons"
      inputMode="numeric"
      placeholder="20,000"
      value={value}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "").slice(0, 7);
        setValue(digits ? Number(digits).toLocaleString("en-US") : "");
      }}
      hint="Saved on the pool for the Chemical calculator."
    />
  );
}

/** Longer labels than this go above their value (as ui.tsx's Field). */
const LONG_LABEL = 18;

type IntakeRun =
  | { chips: IntakeQuestion; rows?: never; last?: never }
  | { chips?: never; rows: IntakeQuestion[]; last: boolean };

/**
 * The intake questions in order: each chip question alone, and the questions between them
 * together, so they share one grouped card.
 */
function intakeRuns(questions: IntakeQuestion[]): IntakeRun[] {
  const runs: IntakeRun[] = [];
  for (const q of questions) {
    const prev = runs.at(-1);
    if (q.type === "multi") runs.push({ chips: q });
    else if (prev?.rows) prev.rows.push(q);
    else runs.push({ rows: [q], last: false });
  }
  const end = runs.at(-1);
  if (end?.rows) end.last = true;
  return runs;
}

/** Set the named fields inside `container` (the visit's Date, Start, Tech). */
function fillFields(container: HTMLElement | null, values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) {
    const el = container?.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`);
    if (!el) continue;
    el.value = value;
    // Controls that follow a field (Arrival's line) hear the change.
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

export function NewJobForm({
  customers,
  team,
  fees,
  questions,
  lockedTech,
  canPlan = false,
  visitMinutes = 30,
  services = "both",
  repairItems = [],
  inspectionFee = null,
  shopInvoiceDay = 1,
  business = null,
}: {
  /** Settings › Payments › Invoice Day: a new plan's default. */
  shopInvoiceDay?: number;
  /** The price book's Pool inspection price, filled in when Pool Inspection is picked. */
  inspectionFee?: number | null;
  /** From the Customer: the price book items a repair can be booked for (owner, 2026-10-19). */
  repairItems?: { id: string; name: string; cents: number }[];
  /** What the shop does: its own jobs, plus Repair for everyone. */
  services?: Services;
  customers: CustomerOption[];
  team: { id: string; name: string }[];
  fees: { id: string; name: string; cents: number }[];
  questions: IntakeQuestion[];
  /** A tech who sees only their own jobs books jobs for themselves. */
  lockedTech?: string;
  /** Owners can start a maintenance plan here (recurring visits). */
  canPlan?: boolean;
  /** Settings › Scheduling: a maintenance visit's length. */
  visitMinutes?: number;
  /** The shop's two businesses (2026-11-26): a Business row when it has a second one. */
  business?: BusinessCompany | null;
}) {
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [customerId, setCustomerId] = useState("");
  const [pool, setPool] = useState("new");
  const [shape, setShape] = useState<DiagramShape | null>(null);
  const [when, setWhen] = useState<"unscheduled" | "scheduled">("scheduled");
  const [fee, setFee] = useState("");
  // Leak detection, a repair, or maintenance: one visit, or a plan that repeats.
  const [kind, setKind] = useState<JobType>(services === "pool" ? "maintenance" : "detection");
  const [repeat, setRepeat] = useState<RepeatChoice | "0">("0");
  const maintenance = kind === "maintenance";
  const detection = kind === "detection";
  const plan = maintenance && canPlan && repeat !== "0";
  const customer = customers.find((c) => c.id === customerId);
  const newPool = mode === "new" || pool === "new";
  const knownGallons = newPool
    ? null
    : (customer?.pools.find((p) => p.id === pool)?.gallons ?? null);
  const visit = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState("");

  // The customer's usual tech and start time (owner, 2026-10-26: "pre-fill what the app already
  // knows"): put in the Tech and Start fields when their pool is picked, and the time again when
  // the Start field comes back (Scheduled, Plan). Only when it's obvious from their last jobs.
  const usual = newPool ? undefined : customer?.pools.find((p) => p.id === pool)?.usual;
  const usualKey = `${customerId}:${pool}`;
  const usualFor = useRef("");
  useEffect(() => {
    const first = usualFor.current !== usualKey;
    usualFor.current = usualKey;
    if (!usual) return;
    const values: Record<string, string> = {};
    if (usual.time) values.time = usual.time;
    if (usual.techId && first && !lockedTech) values.tech = usual.techId;
    fillFields(visit.current, values);
  }, [usual, usualKey, when, plan, lockedTech]);
  const usualTech = usual?.techId ? team.find((t) => t.id === usual.techId)?.name : null;
  const usualNote =
    usual && !lockedTech && (usualTech || usual.time)
      ? `Usually ${[usualTech, usual.time ? minutesLabel(clockToMinutes(usual.time)) : null].filter(Boolean).join(" at ")}.`
      : "";

  // The price, in view for a plan and in More Details otherwise.
  const priceLabel = plan ? "Price per month ($)" : detection ? "Detection fee ($)" : "Price ($)";
  const priceField = (
    <SField
      label={priceLabel}
      stacked={priceLabel.length > LONG_LABEL}
      name="fee"
      inputMode="decimal"
      value={fee}
      onChange={(e) => setFee(e.target.value)}
      hint={
        maintenance
          ? "Billed monthly with the customer's other visits."
          : detection
            ? "Shown on the report and billed on the invoice."
            : "Billed on the invoice. Add parts there before sending."
      }
    />
  );
  const intake = intakeQuestionsFor(questions, kind);
  // What More Details holds, for its closed row.
  const moreHint = [
    mode === "new" ? "other emails" : null,
    newPool ? "pool type, spa, gallons, shape, access notes" : null,
    detection || kind === "inspection" ? (newPool ? null : "gallons") : null,
    maintenance ? null : "second tech",
    kind === "repair" || plan ? null : "price",
    "notes",
  ]
    .filter(Boolean)
    .join(", ")
    .replace(/^./, (c) => c.toUpperCase());

  /** Fill the visit fields from a suggested slot. */
  function fill(values: Record<string, string>) {
    fillFields(visit.current, values);
  }

  return (
    <Draft form="new-job">
      <SettingsForm
        action={createJobAction}
        submit={plan ? "Start Plan" : "Create Job"}
        className="max-w-3xl"
      >
        <Section title="Customer">
          {customers.length ? (
            <Segmented
              label="Who is it for?"
              name="customer_mode"
              value={mode}
              onChange={setMode}
              options={[
                { value: "new", label: "New" },
                { value: "existing", label: "Existing" },
              ]}
            />
          ) : (
            <input type="hidden" name="customer_mode" value="new" />
          )}
          {mode === "existing" ? (
            <SettingsFields labelWidth="auto" className={IN_CARD_END}>
              <SSelect
                label="Customer"
                name="customer"
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                  const next = customers.find((c) => c.id === e.target.value);
                  setPool(next?.pools.length === 1 ? next.pools[0]!.id : "new");
                }}
                options={[
                  { value: "", label: "Choose…" },
                  ...customers.map((c) => ({
                    value: c.id,
                    label: c.detail ? `${c.name} (${c.detail})` : c.name,
                  })),
                ]}
              />
              {customer ? (
                <SSelect
                  label="Pool"
                  name="property"
                  value={pool}
                  onChange={(e) => setPool(e.target.value)}
                  options={[
                    ...customer.pools.map((p) => ({ value: p.id, label: p.label })),
                    { value: "new", label: "Another address…" },
                  ]}
                />
              ) : null}
            </SettingsFields>
          ) : (
            // Phones: the iOS New Event look, each field's name the hint inside it (owner,
            // 2026-11-27), filling the card.
            <SettingsFields labelInside className={HINT_FIELDS}>
              <SField label="Name" name="customer_name" autoComplete="off" />
              <SField label="Phone" name="customer_phone" type="tel" />
              <SSwitch name="text_ok" label={OK_TO_TEXT} hint={OK_TO_TEXT_HINT} />
              <SField label="Email" name="customer_email" type="email" />
            </SettingsFields>
          )}
        </Section>

        {newPool ? (
          <Section title="Address">
            <SettingsFields labelInside className={cx(HINT_ADDRESS, "-mt-4")}>
              <AddressField label="Street address" name="address_line1" />
              <SField label="City" name="city" />
              <SField label="State" name="state" maxLength={2} />
              <SField label="ZIP" name="postal_code" />
            </SettingsFields>
          </Section>
        ) : null}

        <Section title="Visit">
          <div ref={visit} className="space-y-4">
            <Segmented
              label="Job"
              name="job_type"
              value={kind}
              onChange={(next) => {
                setKind(next);
                if (next === "inspection" && inspectionFee != null && !fee)
                  setFee((inspectionFee / 100).toFixed(2));
              }}
              options={newJobTypes(services)}
            />
            {business && hasSecondBusiness(business) && !plan ? (
              <BusinessField
                auto={jobBusiness(business, { type: kind })}
                choices={businessChoices(business)}
              />
            ) : null}
            {maintenance && canPlan ? <PlanRepeat initial="0" once onChange={setRepeat} /> : null}
            {plan ? (
              <SettingsFields labelWidth="auto" className={IN_CARD}>
                <SField
                  label="First visit"
                  name="date"
                  type="date"
                  hint={
                    repeat === "days"
                      ? "Visits start on or after this date."
                      : repeat === "monthly"
                        ? "Repeats on this weekday in the same week each month."
                        : "Repeats on this weekday."
                  }
                />
                <SField
                  label="Time (optional)"
                  name="time"
                  type="time"
                  hint="Blank: route planning picks it."
                />
                <SField
                  label="Visit length (minutes)"
                  stacked
                  name="minutes"
                  inputMode="numeric"
                  defaultValue={String(visitMinutes)}
                />
                <SField label="Last visit (optional)" name="ends_on" type="date" />
              </SettingsFields>
            ) : (
              <Segmented
                label="When"
                name="when"
                value={when}
                onChange={setWhen}
                options={[
                  { value: "scheduled", label: "Scheduled" },
                  { value: "unscheduled", label: "Not Yet" },
                ]}
              />
            )}
            {!plan && when === "scheduled" && !newPool ? (
              <div>
                <Suggestions
                  target={{ property: pool }}
                  pickLabel="Use"
                  onPick={(s) => {
                    fill({ date: s.date, time: minutesToClock(s.startMin), tech: s.techId });
                    setPicked(`${s.dayLabel} at ${s.timeLabel} with ${s.techName}.`);
                  }}
                />
                <p role="status" className="text-[0.9375rem] text-status-pass">
                  {picked ? `Filled in: ${picked}` : usualNote}
                </p>
              </div>
            ) : null}
            {!plan && when === "scheduled" ? (
              // Date, start, and hours: rows of one group, as the Schedule sheet.
              <SettingsFields labelWidth="auto" className={IN_CARD}>
                <SField label="Date" name="date" type="date" />
                <SField label="Start" name="time" type="time" defaultValue="09:00" />
                <SField
                  key={kind}
                  label="Hours"
                  name="hours"
                  inputMode="decimal"
                  defaultValue={maintenance ? String(visitMinutes / 60) : "2"}
                />
              </SettingsFields>
            ) : null}
            {!plan && when === "scheduled" ? <ArrivalFields defaultLength={null} /> : null}
            <SettingsFields labelWidth="auto" className={IN_CARD_END}>
              <SSelect
                label="Tech"
                name="tech"
                defaultValue={lockedTech ?? ""}
                options={
                  lockedTech
                    ? team
                        .filter((t) => t.id === lockedTech)
                        .map((t) => ({ value: t.id, label: t.name }))
                    : [
                        { value: "", label: "Nobody yet" },
                        ...team.map((t) => ({ value: t.id, label: t.name })),
                      ]
                }
              />
              {/* A plan's monthly price is part of starting it, so it stays in view. */}
              {plan ? priceField : null}
              {/* When the customer's monthly invoice is drafted (owner, 2026-11-15: "set the
                  invoice date when setting up a new recurring job"). */}
              {plan ? (
                <SSelect
                  label="Invoice day"
                  name="invoice_day"
                  defaultValue=""
                  options={[
                    { value: "", label: planInvoiceDayLabel(null, shopInvoiceDay) },
                    ...INVOICE_DAYS.map((d) => ({ value: String(d), label: ordinalDay(d) })),
                  ]}
                  hint={PLAN_INVOICE_DAY_FOOTER}
                />
              ) : null}
            </SettingsFields>
          </div>
        </Section>

        {kind === "repair" ? (
          <Section title="From the Customer">
            {/* One or more repairs (owner, 2026-10-22: "add additional repair"); the job's price
              is their sum. */}
            <NewJobRepairs items={repairItems} />
          </Section>
        ) : (detection || kind === "inspection") && intake.length ? (
          <Section title="From the Customer">
            {/* The chips' questions on the card; the others as rows of a group between them. */}
            {intakeRuns(intake).map((run, n) =>
              run.chips ? (
                <fieldset key={run.chips.key}>
                  <legend className="font-medium">{run.chips.label}</legend>
                  {/* Tap all that apply (Pool Inspection's features, 2026-10-20). */}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(run.chips.options ?? []).map((o) => (
                      <ChipToggle key={o} name={`q_${run.chips!.key}`} value={o} label={o} />
                    ))}
                  </div>
                </fieldset>
              ) : (
                <SettingsFields
                  key={run.rows[0]!.key}
                  labelWidth="auto"
                  className={cx(run.last ? IN_CARD_END : IN_CARD, n === 0 && "-mt-4")}
                >
                  {run.rows.map((q) =>
                    q.type === "single" ? (
                      <SSelect
                        key={q.key}
                        label={q.label}
                        stacked={q.label.length > LONG_LABEL}
                        name={`q_${q.key}`}
                        defaultValue=""
                        options={[
                          { value: "", label: "Not asked" },
                          ...(q.options ?? []).map((o) => ({ value: o, label: o })),
                        ]}
                      />
                    ) : (
                      <SField
                        key={q.key}
                        label={q.label}
                        stacked={q.label.length > LONG_LABEL}
                        name={`q_${q.key}`}
                      />
                    ),
                  )}
                </SettingsFields>
              ),
            )}
          </Section>
        ) : null}

        {/* What a call rarely needs, behind one row (owner, 2026-10-29: "New Job in 20
            seconds"). */}
        <MoreDetails hint={moreHint}>
          {mode === "new" || newPool ? (
            <SettingsFields labelWidth="auto" className={cx(IN_CARD, "-mt-4")}>
              {mode === "new" ? (
                <SField
                  label="Other emails (optional)"
                  stacked
                  name="cc_emails"
                  hint="They get reports too. Separate with spaces."
                />
              ) : null}
              {newPool ? (
                <SSelect
                  label="Pool type"
                  name="pool_type"
                  defaultValue=""
                  options={[
                    { value: "", label: "Not sure" },
                    ...(Object.keys(POOL_TYPE_LABELS) as PoolType[]).map((k) => ({
                      value: k,
                      label: POOL_TYPE_LABELS[k],
                    })),
                  ]}
                />
              ) : null}
              {newPool ? <SSwitch name="has_spa" label="Has a spa" /> : null}
              {newPool && !(detection || kind === "inspection") ? (
                <GallonsField known={null} />
              ) : null}
            </SettingsFields>
          ) : null}
          {newPool ? (
            <div className={cx(maintenance && "hidden")}>
              <ShapePicker
                name="diagram_shape"
                value={shape}
                onChange={setShape}
                label="Pool shape (optional)"
                hint="Leave it blank if you don’t know yet; it can be set on the job’s Findings."
              />
            </div>
          ) : null}
          <SettingsFields
            labelWidth="auto"
            className={cx(IN_CARD_END, !(mode === "new" || newPool) && "-mt-4")}
          >
            {newPool ? (
              <STextArea
                label="Access notes (optional)"
                name="access_notes"
                hint="Gate code, dog, where to park."
              />
            ) : null}
            {detection || kind === "inspection" ? (
              <GallonsField key={pool} known={knownGallons} />
            ) : null}
            {maintenance ? null : (
              <SSelect
                label="Second tech (optional)"
                stacked
                name="second_tech"
                defaultValue=""
                options={[
                  { value: "", label: "None" },
                  ...team.map((t) => ({ value: t.id, label: t.name })),
                ]}
              />
            )}
            {fees.length && detection ? (
              <SSelect
                label="Detection price"
                name="fee_item"
                defaultValue=""
                onChange={(e) => {
                  const item = fees.find((f) => f.id === e.target.value);
                  if (item) setFee((item.cents / 100).toFixed(2));
                }}
                options={[
                  { value: "", label: "Pick from the price book…" },
                  ...fees.map((f) => ({
                    value: f.id,
                    label: `${f.name} ($${(f.cents / 100).toFixed(2)})`,
                  })),
                ]}
              />
            ) : null}
            {/* A repair's price is its repairs'; a plan's is above. */}
            {kind === "repair" || plan ? null : priceField}
            {kind === "repair" ? (
              <STextArea
                label="What they said (optional)"
                name="notes"
                hint="Shown to the tech with the job."
              />
            ) : (
              <STextArea label="Notes for the tech (optional)" name="notes" />
            )}
          </SettingsFields>
        </MoreDetails>
      </SettingsForm>
    </Draft>
  );
}
