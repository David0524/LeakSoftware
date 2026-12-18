"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import {
  saveText,
  sendReportAction,
  writeDraft,
  type ReportFormState,
} from "@/app/actions/reports";
import { ON_FILE_NOTE } from "@leakbook/core";
import { reviewWithCustomer } from "@/app/actions/sign-off";
import type { ReportRow } from "@/lib/data";
import { buzz } from "@/lib/haptics";
import { orOffline } from "@/lib/offline";
import { SavedReportActions, type SavedReportOption } from "./saved-reports";
import { CopyLink } from "./settings-forms";
import { useConfirm } from "./sheet";
import { Button, Field, FieldGroup, GroupedTextArea, Notice, buttonClass, cx } from "./ui";
import { SavedNote, useAutosave } from "./undo";

/**
 * Fields inside the report's card sit in a gray well, white grouped rows on it, as the quote's
 * lines (owner, 2026-12-18: fields are iOS grouped rows).
 */
const WELL = "well p-3";

function Status({ state }: { state: ReportFormState }) {
  if (state.error) return <Notice tone="error">{state.error}</Notice>;
  if (state.message) return <Notice tone="success">{state.message}</Notice>;
  return null;
}

/** Write, edit, and send one template's report for a job. */
export function ReportPanel({
  jobId,
  template,
  name,
  draft,
  sent,
  customerEmail,
  emailReady,
  saved = [],
  canSave = false,
  onFile = false,
}: {
  jobId: string;
  template: "homeowner" | "partner";
  name: string;
  draft: ReportRow | null;
  sent: ReportRow[];
  customerEmail: string | null;
  emailReady: boolean;
  /** The shop's saved reports, and whether this person may add one (owners and admins). */
  saved?: SavedReportOption[];
  canSave?: boolean;
  /** Without Text and Call Customers (owner, 2026-11-23): it goes to the email on file. */
  onFile?: boolean;
}) {
  const [draftState, draftAction, drafting] = useActionState(orOffline(writeDraft), {});
  const [sendState, sendAction, sending] = useActionState(orOffline(sendReportAction), {});
  const [reviewState, reviewAction, reviewing] = useActionState(orOffline(reviewWithCustomer), {});
  const problems = draft?.ai_draft?.problems ?? [];
  // The report went out: a tap you can feel (owner, 2026-10-26).
  useEffect(() => {
    if (sendState.message && !sendState.error) buzz("reportSent");
  }, [sendState]);
  // A submit button's name/value is not passed to a formAction, so each one sets its channel.
  const sendVia = (form: FormData, channel: "email" | "sms_device") => {
    form.set("channel", channel);
    sendAction(form);
  };
  const latestSent = sent.find((r) => r.status === "sent");
  // The report text folds away under a Report Text disclosure row (owner, 2026-10-20). Folded
  // on load when there is a draft already; opened by Write Draft.
  const [open, setOpen] = useState(false);
  const bodyId = `report-${template}-draft`;
  const [confirm, confirmSheet] = useConfirm();
  const writeForm = useRef<HTMLFormElement>(null);
  const confirmed = useRef(false);
  const draftForm = useRef<HTMLFormElement>(null);
  const hasDraft = !!draft?.final_sections;
  // Each draft written gets fresh text boxes (keyed by this count), so text on screen from the
  // draft it replaced can't be autosaved over the new one.
  const [written, setWritten] = useState(0);
  const [seenDraftState, setSeenDraftState] = useState(draftState);
  if (draftState !== seenDraftState) {
    setSeenDraftState(draftState);
    if (draftState.message) setWritten(written + 1);
  }

  // The text saves by itself a second after typing stops, and when a box or the page is left
  // (owner, 2026-10-20: no Save Text button).
  const sections = () =>
    JSON.stringify(
      [...(draftForm.current?.querySelectorAll("textarea") ?? [])].map((t) => t.value),
    );
  const serverText = JSON.stringify(draft?.final_sections?.map((s) => s.text) ?? []);
  const autosave = useAutosave(serverText, () => {
    const el = draftForm.current;
    if (!el) return Promise.resolve(null);
    const form = new FormData(el);
    form.set("auto", "1");
    return saveText({}, form).then((r) => r.error ?? null);
  });

  // Writing a draft pauses autosave (see the Write Draft form's action); once the new draft is
  // on screen, or writing failed, saving picks up again from what the server now holds.
  const { reset } = autosave;
  const draftKey = `${draft?.id ?? ""}-${written}`;
  const latestText = useRef(serverText);
  useEffect(() => {
    latestText.current = serverText;
  });
  useEffect(() => {
    reset(latestText.current);
  }, [draftKey, reset]);
  useEffect(() => {
    if (draftState.error) reset();
  }, [draftState, reset]);

  const status = (
    <div className="space-y-3">
      <Status state={sendState} />
      {sendState.sms ? (
        <div className="space-y-2">
          <CopyLink
            url={sendState.sms}
            label="Message to text the customer"
            button="Copy Message"
          />
        </div>
      ) : null}
    </div>
  );

  return (
    <section
      aria-labelledby={`report-${template}`}
      className="card p-5"
      data-testid={`report-${template}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 id={`report-${template}`} className="font-display text-xl font-bold">
          {name}
        </h3>
        {latestSent?.token ? (
          <a
            href={`/r/${latestSent.token}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center text-link underline"
          >
            View version {latestSent.version}
          </a>
        ) : null}
      </div>

      {/* Sending comes first, right under the status line (owner, 2026-10-20). */}
      {latestSent ? (
        <form className="mt-1" data-testid="finished-report">
          <input type="hidden" name="job" value={jobId} />
          <input type="hidden" name="report" value={latestSent.id} />
          <p className="text-[0.9375rem] text-text-muted">
            <span className="font-medium text-text">Version {latestSent.version} is finished</span>
            {" · "}Send it to the customer, or download the PDF.
          </p>
          <SendControls
            id={latestSent.id}
            customerEmail={customerEmail}
            emailReady={emailReady}
            sending={sending}
            sendVia={sendVia}
            primary={!hasDraft}
            onFile={onFile}
          />
          {latestSent.token ? (
            <a
              href={`/r/${latestSent.token}/pdf`}
              target="_blank"
              rel="noreferrer"
              className={buttonClass("quiet", "mt-2 -ml-3 px-3")}
            >
              Download PDF
            </a>
          ) : null}
        </form>
      ) : (
        <p className="mt-1 text-[0.9375rem] text-text-muted">
          {hasDraft ? `Draft version ${draft!.version}.` : "No draft yet."}
        </p>
      )}
      {latestSent ? <div className="mt-3">{status}</div> : null}

      <form
        ref={writeForm}
        action={(form) => {
          setOpen(true);
          autosave.pause();
          draftAction(form);
        }}
        className="mt-4 flex flex-wrap items-center gap-3"
        onSubmit={(e) => {
          // Writing again replaces the draft's text, edits included: ask first.
          if (!hasDraft || confirmed.current) {
            confirmed.current = false;
            return;
          }
          e.preventDefault();
          void confirm({
            title: "Write the draft again?",
            message: "The new draft replaces this one, including your edits.",
            confirmLabel: "Replace Draft",
            destructive: true,
          }).then((ok) => {
            if (!ok) return;
            confirmed.current = true;
            writeForm.current?.requestSubmit();
          });
        }}
      >
        <input type="hidden" name="job" value={jobId} />
        <input type="hidden" name="template" value={template} />
        <Button type="submit" kind={hasDraft ? "secondary" : "primary"} disabled={drafting}>
          {drafting ? "Writing…" : hasDraft ? "Write the Draft Again" : "Write Draft"}
        </Button>
      </form>
      <div className="mt-3">
        <Status state={draftState} />
      </div>

      {draft?.final_sections ? (
        <div className="mt-2 border-t-[0.5px] border-separator">
          <Disclosure open={open} onToggle={() => setOpen(!open)} controls={bodyId}>
            Report Text
          </Disclosure>
          <div id={bodyId} hidden={!open}>
            {problems.length ? (
              <div className="mt-2">
                <Notice tone="warning">
                  <p className="font-semibold">Check these before sending:</p>
                  <ul className="mt-1 list-disc pl-5">
                    {problems.map((p, i) => (
                      <li key={i}>{p.message}</li>
                    ))}
                  </ul>
                </Notice>
              </div>
            ) : null}
            <div className="mt-4">
              <SavedReportActions
                form={draftForm}
                saved={saved}
                canSave={canSave}
                onUsed={() => {
                  autosave.change(sections());
                  void autosave.flush();
                }}
              />
            </div>
            {/* One form: Send and Review take the text on screen, so no edit is left behind. */}
            <form ref={draftForm} key={draftKey} className="mt-4 space-y-4">
              <input type="hidden" name="job" value={jobId} />
              <input type="hidden" name="report" value={draft.id} />
              {/* Each section's key and title, in the same order as its text below. */}
              {draft.final_sections.map((s) => (
                <span key={s.key}>
                  <input type="hidden" name="key" value={s.key} />
                  <input type="hidden" name="title" value={s.title} />
                </span>
              ))}
              {/* The sections as rows of one group: the title above, the text below. */}
              <div className={WELL}>
                <FieldGroup>
                  {draft.final_sections.map((s) => (
                    <GroupedTextArea
                      key={s.key}
                      label={s.title}
                      // Saves by itself: never counts as unsaved (Discard changes).
                      data-autosave
                      id={`${draft.id}-${s.key}`}
                      name="text"
                      defaultValue={s.text}
                      rows={Math.min(12, Math.max(3, s.text.split("\n").length + 2))}
                      onChange={() => autosave.change(sections())}
                      onBlur={() => void autosave.flush()}
                    />
                  ))}
                </FieldGroup>
              </div>
              <SavedNote status={autosave.status} className="block min-h-6" />

              <div className="mt-6 border-t-[0.5px] border-separator pt-4">
                <h4 className="font-medium">Finish version {draft.version}</h4>
                <p className="text-[0.9375rem] text-text-muted">
                  Hand the phone to the customer to read and sign. Signing locks this version.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Button type="submit" formAction={reviewAction} disabled={reviewing}>
                    {reviewing ? "Opening…" : "Review with Customer"}
                  </Button>
                </div>
                {reviewState.error ? (
                  <div className="mt-3">
                    <Notice tone="error">{reviewState.error}</Notice>
                  </div>
                ) : null}
                <details className="mt-4" data-testid="send-unsigned">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-link">
                    Send Without a Signature
                  </summary>
                  <p className="text-[0.9375rem] text-text-muted">Sending locks this version.</p>
                  <SendControls
                    id={draft.id}
                    customerEmail={customerEmail}
                    emailReady={emailReady}
                    sending={sending}
                    sendVia={sendVia}
                    onFile={onFile}
                  />
                </details>
              </div>
            </form>
          </div>
        </div>
      ) : null}
      {latestSent ? null : <div className="mt-3">{status}</div>}

      {/* Earlier versions, folded away (owner, 2026-10-20). */}
      {sent.length ? (
        <details
          className="group mt-4 border-t-[0.5px] border-separator"
          data-testid="report-versions"
        >
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold text-link [&::-webkit-details-marker]:hidden">
            Versions ({sent.length})
            <svg
              viewBox="0 0 24 24"
              className="size-5 transition-transform group-open:rotate-90"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M9 6l6 6-6 6" />
            </svg>
          </summary>
          <ul className="divide-y-[0.5px] divide-separator">
            {sent.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-3 py-1">
                <span className="text-[0.9375rem]">
                  Version {r.version}
                  <span className="text-text-muted">
                    {" · "}
                    {r.sent_at
                      ? new Date(r.sent_at).toLocaleString("en-US", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })
                      : ""}
                    {r.status === "superseded" ? " · replaced" : ""}
                  </span>
                </span>
                {r.token ? (
                  <span className="flex gap-1">
                    <a
                      href={`/r/${r.token}`}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Version ${r.version} report`}
                      className={buttonClass("quiet", "px-3 text-[0.9375rem]")}
                    >
                      Report
                    </a>
                    <a
                      href={`/r/${r.token}/pdf`}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Version ${r.version} PDF`}
                      className={buttonClass("quiet", "px-3 text-[0.9375rem]")}
                    >
                      PDF
                    </a>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {confirmSheet}
    </section>
  );
}

/** A disclosure row (apple-design: disclosure-controls.md): its name, then a chevron. */
function Disclosure({
  open,
  onToggle,
  controls,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  controls: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className="flex min-h-11 w-full items-center gap-2 text-left font-semibold text-link"
    >
      {children}
      <svg
        viewBox="0 0 24 24"
        className={cx("size-5 transition-transform", open && "rotate-90")}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  );
}

/** Email or text one report; used for the draft (unsigned) and for a finished version. */
function SendControls({
  id,
  customerEmail,
  emailReady,
  sending,
  sendVia,
  primary = false,
  onFile = false,
}: {
  id: string;
  onFile?: boolean;
  customerEmail: string | null;
  emailReady: boolean;
  sending: boolean;
  sendVia: (form: FormData, channel: "email" | "sms_device") => void;
  primary?: boolean;
}) {
  return (
    <>
      {onFile ? (
        <p className="mt-3 text-[0.9375rem] text-text-muted">{ON_FILE_NOTE}</p>
      ) : (
        <div className={cx(WELL, "mt-3")}>
          <Field
            label="Customer email"
            id={`${id}-to`}
            name="to"
            type="email"
            defaultValue={customerEmail ?? ""}
          />
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <Button
          type="submit"
          kind={primary ? "primary" : "secondary"}
          formAction={(f) => sendVia(f, "email")}
          disabled={sending || !emailReady}
          title={emailReady ? undefined : "Email isn’t set up yet"}
        >
          {sending ? "Sending…" : "Send by Email"}
        </Button>
        <Button
          type="submit"
          formAction={(f) => sendVia(f, "sms_device")}
          kind="secondary"
          disabled={sending}
        >
          Send by Text
        </Button>
      </div>
      {!emailReady ? (
        <p className="mt-2 text-[0.9375rem] text-text-muted">
          Email isn’t set up yet. “Send by Text” gives you a link and message to text the customer.
        </p>
      ) : null}
    </>
  );
}
