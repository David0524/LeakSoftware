import { test } from "@playwright/test";
import { OWNER, signIn } from "./helpers";

const OUT = process.env.TOUR_DIR ?? "/tmp/tour";
const PAGES = (process.env.TOUR_PAGES ?? "/jobs/new,/settings/company,/settings/scheduling,/quotes/new,/more/profile,/customers").split(",");

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
test("tour", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page, OWNER);
  for (const path of PAGES) {
    if (path === "@schedule") {
      await page.goto("/jobs");
      await page.locator("a[href^='/jobs/0']").first().click();
      await page.getByRole("button", { name: /Change Schedule|Schedule Job/ }).first().click();
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${OUT}/schedule-sheet.png` });
      continue;
    }
    await page.goto(path);
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/${path.replace(/\W+/g, "_")}.png`, fullPage: true });
  }
});
