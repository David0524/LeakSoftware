import { expect, test } from "@playwright/test";
import { signedInClient } from "./backend";
import { OWNER, RUN, signIn } from "./helpers";
import { PHONE } from "./money";

// Arrival windows (owner, 2026-12-17; docs/plans/arrival-windows.md): Change Schedule's Arrival
// sets a window the customer is told, starting at Start; the job page then shows the window with
// the planned arrival under it, and Exact Time takes it away. Its own customer, canceled after.

const SCREENS = process.env.E2E_SCREENSHOTS;
const NAME = `Window Test ${RUN}`;

test.use({ ...PHONE });

/** Tomorrow in Phoenix, the demo shop's zone. */
function tomorrow(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Phoenix" }).format(
    new Date(Date.now() + 86_400_000),
  );
}

test("Change Schedule sets an arrival window, and Exact Time takes it away", async ({ page }) => {
  const owner = await signedInClient(OWNER.email, OWNER.password);
  const { data: who } = await owner.auth.getUser();
  const { data: membership } = await owner
    .from("membership")
    .select("company_id")
    .eq("user_id", who.user!.id)
    .limit(1)
    .single();
  const { data: id, error } = await owner.rpc("create_job", {
    target_company: membership!.company_id,
    new_customer: { name: NAME },
    existing_customer: null,
    new_property: { address_line1: "1 E Washington St", city: "Phoenix", state: "AZ" },
    existing_property: null,
    job: { status: "unscheduled", assigned_user_id: who.user!.id },
    components: [],
  });
  if (error) throw error;
  try {
    await signIn(page, OWNER, `/jobs/${id}`);
    await page.getByRole("button", { name: "Schedule Job" }).click();
    const sheet = page.getByRole("dialog", { name: "Schedule" });
    await sheet.getByLabel("Date").fill(tomorrow());
    await sheet.getByLabel("Start").fill("09:00");
    await sheet.getByRole("radio", { name: "Window" }).click();
    await sheet.getByRole("radio", { name: "2 hr" }).click();
    await expect(sheet.getByText("The customer is told 9:00–11:00 AM.")).toBeVisible();
    if (SCREENS) await page.screenshot({ path: `${SCREENS}/arrival-window-sheet.png` });
    await sheet.getByRole("button", { name: "Save Schedule" }).click();
    await expect(page.getByText("Scheduled.")).toBeVisible();
    await expect(page.getByText(/9:00–11:00 AM/).first()).toBeVisible();
    await expect(page.getByText("Planned 9:00 AM")).toBeVisible();
    const row = await owner
      .from("job")
      .select("arrival_from, arrival_to")
      .eq("id", id as string)
      .single();
    expect(
      (Date.parse(row.data!.arrival_to as string) - Date.parse(row.data!.arrival_from as string)) /
        60_000,
    ).toBe(120);
    if (SCREENS) await page.screenshot({ path: `${SCREENS}/arrival-window-job.png` });

    // Opening it again shows the window; Exact Time clears it.
    await page.getByRole("button", { name: "Change Schedule" }).click();
    await expect(sheet.getByRole("radio", { name: "Window" })).toBeChecked();
    await expect(sheet.getByRole("radio", { name: "2 hr" })).toBeChecked();
    await sheet.getByRole("radio", { name: "Exact Time" }).click();
    await sheet.getByRole("button", { name: "Save Schedule" }).click();
    await expect(page.getByText("Planned 9:00 AM")).toHaveCount(0);
    await expect
      .poll(async () => {
        const r = await owner
          .from("job")
          .select("arrival_from")
          .eq("id", id as string)
          .single();
        return r.data?.arrival_from ?? null;
      })
      .toBeNull();
  } finally {
    await owner
      .from("job")
      .update({ status: "canceled" })
      .eq("id", id as string);
  }
});
