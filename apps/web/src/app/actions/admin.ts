"use server";

import { revalidatePath } from "next/cache";
import {
  COST_CATEGORIES,
  PAYERS,
  parseDollars,
  PROMO_MAX_FREE_MONTHS,
  PROMO_MAX_PERCENT_MONTHS,
  REPEATS,
  validPromoCode,
} from "@leakbook/core";
import { cookies } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { ACTIVE_COMPANY_COOKIE } from "@/lib/auth";
import { sendPasswordReset } from "@/server/password-reset";
import { retryRegistration } from "@/server/texting-registration";
import { logStaffAction, requireStaff } from "@/server/staff";
import { staffActionError, staffFailure } from "@/server/staff-error";

import { friendlyDbError } from "@/lib/limits";
// The Admin portal's actions (owner, 2026-10-22). Each checks staff and two-step, writes the
// staff log, and asks for a reason where it changes a shop or a person.

export interface AdminState {
  error?: string;
  message?: string;
}

/**
 * What staff see when an action fails (owner, 2026-10-27): a sentence, never the database's or
 * a provider's text, which goes to the server log. An action that throws (the staff log, a
 * missing key) answers the same way instead of breaking the page.
 */
async function guarded(where: string, run: () => Promise<AdminState>): Promise<AdminState> {
  try {
    return await run();
  } catch (e) {
    unstable_rethrow(e);
    return { error: staffActionError(e, where) };
  }
}

/** A refusal from the database: the portal's own sentences stay, anything raw is replaced. */
function refused(error: { message: string }, where: string): AdminState {
  console.error(`[admin] ${where}:`, error.message);
  return { error: friendlyDbError(error.message) };
}

const text = (form: FormData, key: string, max = 500) =>
  String(form.get(key) ?? "")
    .trim()
    .slice(0, max);

async function shopName(
  db: Awaited<ReturnType<typeof requireStaff>>["db"],
  id: string,
): Promise<string | null> {
  const { data } = await db.from("company").select("name").eq("id", id).maybeSingle();
  return (data?.name as string | undefined) ?? null;
}

/**
 * Open Shop: a support session in the shop's own office, View Only or Can Make Changes, for
 * 30 minutes to 2 hours, with a reason (owner: staff open shops without asking, logged).
 */
export async function startSupport(_: AdminState, form: FormData): Promise<AdminState> {
  return guarded("startSupport", () => startSupportAction(form));
}

async function startSupportAction(form: FormData): Promise<AdminState> {
  const { staff, db } = await requireStaff();
  const companyId = text(form, "company_id", 40);
  const reason = text(form, "reason");
  const minutes = Number(form.get("minutes"));
  const access = form.get("access") === "edit" ? "edit" : "view";
  if (reason.length < 3) return { error: "Say why you’re opening this shop." };
  const name = await shopName(db, companyId);
  if (!name) return { error: "That shop no longer exists." };
  const { error } = await db.rpc("admin_start_support", {
    target_company: companyId,
    staff_user: staff.id,
    staff_email: staff.email,
    why: reason,
    minutes,
    how: access,
  });
  if (error) return refused(error, "start support");
  await logStaffAction(staff, "support_start", {
    companyId,
    companyName: name,
    reason,
    details: { access, minutes },
  });
  (await cookies()).set(ACTIVE_COMPANY_COOKIE, companyId, {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
  redirect("/home");
}

/** Extend Trial by 7, 14, or 30 days (owner, 2026-10-22). */
export async function extendTrial(_: AdminState, form: FormData): Promise<AdminState> {
  return guarded("extendTrial", () => extendTrialAction(form));
}

async function extendTrialAction(form: FormData): Promise<AdminState> {
  const { staff, db } = await requireStaff();
  const companyId = text(form, "company_id", 40);
  const days = Number(form.get("days"));
  const reason = text(form, "reason");
  if (reason.length < 3) return { error: "Say why the trial is being extended." };
  const { data, error } = await db.rpc("admin_extend_trial", {
    target_company: companyId,
    days,
  });
  if (error) return refused(error, "extend trial");
  await logStaffAction(staff, "trial_extend", {
    companyId,
    companyName: await shopName(db, companyId),
    reason,
    details: { days, ends_at: data },
  });
  revalidatePath(`/k4cs4uxrntb27z/shops/${companyId}`);
  return { message: `Trial extended by ${days} days.` };
}

/** Make Demo Shop (no charge, like the VIP26 code) or End Demo (a week of trial). */
export async function setDemo(_: AdminState, form: FormData): Promise<AdminState> {
  return guarded("setDemo", () => setDemoAction(form));
}

async function setDemoAction(form: FormData): Promise<AdminState> {
  const { staff, db } = await requireStaff();
  const companyId = text(form, "company_id", 40);
  const demo = form.get("demo") === "1";
  const reason = text(form, "reason");
  if (reason.length < 3)
    return { error: demo ? "Say why this shop is free." : "Say why the demo is ending." };
  const { error } = await db.rpc("admin_set_demo", { target_company: companyId, demo });
  if (error) return refused(error, "set demo");
  await logStaffAction(staff, demo ? "demo_on" : "demo_off", {
    companyId,
    companyName: await shopName(db, companyId),
    reason,
  });
  revalidatePath(`/k4cs4uxrntb27z/shops/${companyId}`);
  return {
    message: demo ? "This is a demo shop now." : "Demo ended. The shop has a week of trial.",
  };
}

/** A staff note on a shop (kept with who wrote it and when). */
export async function addShopNote(_: AdminState, form: FormData): Promise<AdminState> {
  return guarded("addShopNote", () => addShopNoteAction(form));
}

async function addShopNoteAction(form: FormData): Promise<AdminState> {
  const { staff, db } = await requireStaff();
  const companyId = text(form, "company_id", 40);
  const note = text(form, "note", 4000);
  if (!note) return { error: "Write a note first." };
  const { error } = await db
    .from("shop_note")
    .insert({ company_ref: companyId, staff_email: staff.email, note });
  if (error) return refused(error, "add note");
  await logStaffAction(staff, "note", {
    companyId,
    companyName: await shopName(db, companyId),
  });
  revalidatePath(`/k4cs4uxrntb27z/shops/${companyId}`);
  return { message: "Note saved." };
}

/**
 * Turn Off Two-Step for someone who lost their authenticator, after checking it's really them
 * (it was a manual SQL step in HANDOVER). Removes their factors and the profile flag.
 */
export async function turnOffTwoStep(_: AdminState, form: FormData): Promise<AdminState> {
  return guarded("turnOffTwoStep", () => turnOffTwoStepAction(form));
}

async function turnOffTwoStepAction(form: FormData): Promise<AdminState> {
  const { staff, db } = await requireStaff();
  const userId = text(form, "user_id", 40);
  const reason = text(form, "reason");
  if (form.get("checked") !== "1")
    return { error: "First check it’s really them, from their account’s email or a call." };
  if (reason.length < 3) return { error: "Say how you checked it’s them." };
  const { data: user, error: findError } = await db.auth.admin.getUserById(userId);
  if (findError || !user.user) return { error: "No such person." };
  const { data: factors, error: listError } = await db.auth.admin.mfa.listFactors({ userId });
  if (listError) return { error: staffFailure(listError.message, "list factors").message };
  for (const f of factors.factors) {
    const { error } = await db.auth.admin.mfa.deleteFactor({ id: f.id, userId });
    if (error) return { error: staffFailure(error.message, "delete factor").message };
  }
  const { error } = await db.rpc("set_two_step", { target_user: userId, enabled: false });
  if (error) return refused(error, "two-step flag");
  await logStaffAction(staff, "two_step_off", {
    targetUser: userId,
    targetEmail: user.user.email ?? null,
    reason,
    details: { factors_removed: factors.factors.length },
  });
  revalidatePath(`/k4cs4uxrntb27z/people/${userId}`);
  return {
    message: "Two-step is off. They sign in with their password and can turn it on again.",
  };
}

/**
 * Send Password Reset (owner, 2026-10-22): the same email the person gets from Forgot
 * Password?, to their own address. Staff never see or set the password.
 */
export async function staffPasswordReset(_: AdminState, form: FormData): Promise<AdminState> {
  return guarded("staffPasswordReset", () => staffPasswordResetAction(form));
}

async function staffPasswordResetAction(form: FormData): Promise<AdminState> {
  const { staff, db } = await requireStaff();
  const userId = text(form, "user_id", 40);
  const { data: user } = await db.auth.admin.getUserById(userId);
  const email = user.user?.email;
  if (!email) return { error: "No such person." };
  const outcome = await sendPasswordReset(email);
  if (outcome === "unavailable") return { error: "Email isn’t switched on for Sundeck Pro yet." };
  if (outcome === "too_many")
    return { error: "This address already got 3 reset emails this hour. Try again later." };
  await logStaffAction(staff, "password_reset", { targetUser: userId, targetEmail: email });
  revalidatePath(`/k4cs4uxrntb27z/people/${userId}`);
  return { message: `Reset link sent to ${email}. It works for an hour.` };
}

/**
 * Leave Out of Counts / Count Again (owner, 2026-11-16: "Do not include this on our
 * finances"): Sundeck Pro's own shops and accounts keep working but the portal doesn't count
 * them.
 */
export async function setInternal(_: AdminState, form: FormData): Promise<AdminState> {
  return guarded("setInternal", () => setInternalAction(form));
}

async function setInternalAction(form: FormData): Promise<AdminState> {
  const { staff, db } = await requireStaff();
  const kind = form.get("kind") === "person" ? "person" : "shop";
  const id = text(form, "id", 40);
  const on = form.get("internal") === "1";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "No such shop or person." };
  const column = kind === "shop" ? "company_ref" : "user_ref";
  const { error } = on
    ? await db
        .from("admin_internal")
        .upsert(
          { [column]: id, staff_email: staff.email },
          { onConflict: column, ignoreDuplicates: true },
        )
    : await db.from("admin_internal").delete().eq(column, id);
  if (error) return refused(error, "set internal");
  if (kind === "shop") {
    await logStaffAction(staff, on ? "internal_on" : "internal_off", {
      companyId: id,
      companyName: await shopName(db, id),
    });
  } else {
    const { data } = await db.auth.admin.getUserById(id);
    await logStaffAction(staff, on ? "internal_on" : "internal_off", {
      targetUser: id,
      targetEmail: data.user?.email ?? null,
    });
  }
  revalidatePath(`/k4cs4uxrntb27z/${kind === "shop" ? "shops" : "people"}/${id}`);
  return {
    message: on ? "Left out of the counts. It still works as usual." : "Counted again.",
  };
}

/** Add or change a company cost: a service we pay for or a one-time expense, and who paid. */
export async function saveCost(_: AdminState, form: FormData): Promise<AdminState> {
  return guarded("saveCost", () => saveCostAction(form));
}

async function saveCostAction(form: FormData): Promise<AdminState> {
  const { staff, db } = await requireStaff();
  const id = text(form, "id", 40);
  const name = text(form, "name", 120);
  const repeats = text(form, "repeats", 10);
  const paid = text(form, "paid_by", 10);
  const category = text(form, "category", 20);
  const amountText = text(form, "amount", 20);
  const spentOn = text(form, "spent_on", 10);
  const endedOn = text(form, "ended_on", 10);
  const note = text(form, "note", 1000);
  if (!name) return { error: "Say what it’s for." };
  if (!(REPEATS as readonly string[]).includes(repeats)) return { error: "Choose how often." };
  if (!(PAYERS as readonly string[]).includes(paid)) return { error: "Choose who paid." };
  const amount = amountText ? parseDollars(amountText) : null;
  if (amountText && amount === null) return { error: "Enter the amount in dollars, like 25.00." };
  if (amount === null && repeats === "once") return { error: "Enter the amount." };
  if (amount !== null && (amount < 0 || amount > 100_000_000))
    return { error: "Enter an amount from $0 to $1,000,000." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(spentOn)) return { error: "Choose the date." };
  if (endedOn && (!/^\d{4}-\d{2}-\d{2}$/.test(endedOn) || endedOn < spentOn))
    return { error: "The end date is before it started." };
  const row = {
    name,
    repeats,
    paid_by: paid,
    category: (COST_CATEGORIES as readonly string[]).includes(category) ? category : "other",
    amount_cents: amount,
    spent_on: spentOn,
    ended_on: repeats === "once" ? null : endedOn || null,
    note: note || null,
    updated_at: new Date().toISOString(),
  };
  const { error } = id
    ? await db.from("company_cost").update(row).eq("id", id)
    : await db.from("company_cost").insert({ ...row, created_by: staff.email });
  if (error) return refused(error, "save cost");
  await logStaffAction(staff, id ? "cost_change" : "cost_add", {
    details: { name, amount_cents: amount, repeats, paid_by: paid },
  });
  revalidatePath("/k4cs4uxrntb27z/finances");
  return { message: id ? "Saved." : "Added." };
}

export async function deleteCost(_: AdminState, form: FormData): Promise<AdminState> {
  return guarded("deleteCost", () => deleteCostAction(form));
}

async function deleteCostAction(form: FormData): Promise<AdminState> {
  const { staff, db } = await requireStaff();
  const id = text(form, "id", 40);
  const { data, error } = await db
    .from("company_cost")
    .delete()
    .eq("id", id)
    .select("name, amount_cents, paid_by")
    .maybeSingle();
  if (error) return refused(error, "delete cost");
  if (!data) return { error: "It was already deleted." };
  await logStaffAction(staff, "cost_delete", { details: data });
  revalidatePath("/k4cs4uxrntb27z/finances");
  return { message: "Deleted." };
}

/**
 * New Code (owner, 2026-11-23: "i think promo code might be best"): free months (the trial
 * runs that many months from sign-up: 3 is "3 months free") and/or a percent off for some paid
 * months or forever, with an optional end date and most uses. The offer can't be changed
 * afterwards; a code is turned off instead.
 */
export async function addPromoCode(_: AdminState, form: FormData): Promise<AdminState> {
  return guarded("addPromoCode", () => addPromoCodeAction(form));
}

const wholeNumber = (v: string) => (/^\d{1,4}$/.test(v) ? Number(v) : NaN);

async function addPromoCodeAction(form: FormData): Promise<AdminState> {
  const { staff, db } = await requireStaff();
  const code = text(form, "code", 40);
  const free = wholeNumber(text(form, "free_months", 4) || "0");
  const percentText = text(form, "percent_off", 4);
  const percent = percentText ? wholeNumber(percentText) : null;
  const forever = form.get("percent_for") === "forever";
  const months = percent === null || forever ? null : wholeNumber(text(form, "percent_months", 4));
  const endsOn = text(form, "ends_on", 10);
  const maxText = text(form, "max_uses", 6);
  const maxUses = maxText ? Number(maxText) : null;
  const note = text(form, "note", 500);
  if (!validPromoCode(code)) return { error: "A code is 3 to 24 letters and numbers." };
  if (!Number.isInteger(free) || free < 0 || free > PROMO_MAX_FREE_MONTHS)
    return { error: `Free months are 0 to ${PROMO_MAX_FREE_MONTHS}.` };
  if (percent !== null && (!Number.isInteger(percent) || percent < 1 || percent > 100))
    return { error: "Percent off is 1 to 100." };
  if (
    months !== null &&
    (!Number.isInteger(months) || months < 1 || months > PROMO_MAX_PERCENT_MONTHS)
  )
    return { error: `The percent off lasts 1 to ${PROMO_MAX_PERCENT_MONTHS} months, or forever.` };
  if (endsOn && !/^\d{4}-\d{2}-\d{2}$/.test(endsOn)) return { error: "Choose the end date." };
  if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1))
    return { error: "Most uses is a whole number, 1 or more." };
  const { data, error } = await db.rpc("admin_add_promo_code", {
    new_code: code,
    free_months: free,
    percent_off: percent,
    percent_months: months,
    // The end of that day, Arizona time (no daylight saving), so the code works all day.
    ends_at: endsOn ? `${endsOn}T23:59:59-07:00` : null,
    max_uses: maxUses,
    note: note || null,
    staff_email: staff.email,
  });
  if (error)
    return error.code === "22023" || error.code === "23505"
      ? { error: error.message }
      : refused(error, "add promo code");
  await logStaffAction(staff, "promo_add", {
    details: {
      code: data,
      free_months: free,
      percent_off: percent,
      percent_months: months,
      ends_on: endsOn || null,
      max_uses: maxUses,
    },
  });
  revalidatePath("/k4cs4uxrntb27z/codes");
  return { message: `${data as string} is ready to use.` };
}

/** Turn Off (new shops can't use it; shops that did keep their offer) or Turn On a code. */
export async function setPromoCodeActive(_: AdminState, form: FormData): Promise<AdminState> {
  return guarded("setPromoCodeActive", () => setPromoCodeActiveAction(form));
}

async function setPromoCodeActiveAction(form: FormData): Promise<AdminState> {
  const { staff, db } = await requireStaff();
  const code = text(form, "code", 40);
  const on = form.get("active") === "1";
  const { error } = await db.rpc("admin_set_promo_code_active", {
    target_code: code,
    on_now: on,
  });
  if (error)
    return error.code === "22023" ? { error: error.message } : refused(error, "promo code on");
  await logStaffAction(staff, on ? "promo_on" : "promo_off", { details: { code } });
  revalidatePath("/k4cs4uxrntb27z/codes");
  return { message: on ? "Turned on." : "Turned off. Shops that used it keep their offer." };
}

/** Admin › Texting: check a shop's texting registration again now (logged). */
export async function retryTexting(_: AdminState, form: FormData): Promise<AdminState> {
  return guarded("retryTexting", async () => {
    const { staff, db } = await requireStaff();
    const id = text(form, "registration_id", 64);
    const { data } = await db
      .from("texting_registration")
      .select("company_id")
      .eq("id", id)
      .maybeSingle();
    if (!data) return { error: "That registration is gone." };
    const companyId = data.company_id as string;
    await retryRegistration(id);
    await logStaffAction(staff, "texting_retry", {
      companyId,
      companyName: await shopName(db, companyId),
    });
    revalidatePath("/k4cs4uxrntb27z/texting");
    return { message: "It’s checked again within 30 minutes." };
  });
}
