import { expect, test, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { signedInClient } from "./backend";
import { OWNER, RUN, signIn } from "./helpers";

// Routing (owner request, 2026-10-13): Optimize orders a tech's day for the least driving
// and keeps a promised time; jobs move between the tray and a tech's day by Move… and by
// dragging; Suggest Times fits a job into the routes already planned; addresses link to
// directions; Today shows a tech's route. No routing key in CI: drive times
// are the built-in estimate.
//
// Real public places (approximate coordinates), never homes.
const PLACES = {
  zoo: {
    address_line1: "455 N Galvin Pkwy",
    city: "Phoenix",
    postal_code: "85008",
    lat: 33.45006,
    lng: -111.94886,
  },
  goodyear: {
    address_line1: "1933 S Ballpark Way",
    city: "Goodyear",
    postal_code: "85338",
    lat: 33.4283,
    lng: -112.3887,
  },
  scottsdale: {
    address_line1: "3839 N Drinkwater Blvd",
    city: "Scottsdale",
    postal_code: "85251",
    lat: 33.4919,
    lng: -111.9236,
  },
  tempe: {
    address_line1: "3500 S Rural Rd",
    city: "Tempe",
    postal_code: "85282",
    lat: 33.3925,
    lng: -111.9264,
  },
} as const;
type Place = keyof typeof PLACES;

const name = (p: Place) => `${p[0]!.toUpperCase()}${p.slice(1)} Pool ${RUN}`;

/** A weekday 2 to 10 months out, so the test has the day to itself. */
function quietDay(): string {
  const d = new Date(Date.now() + (60 + Math.floor(Math.random() * 240)) * 86_400_000);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** The demo shop is in Phoenix (UTC−7 all year). */
const at = (date: string, hhmm: string) => `${date}T${hhmm}:00-07:00`;

async function makeJob(
  db: SupabaseClient,
  company: string,
  place: Place,
  job: { tech?: string; date?: string; time?: string; fixed?: boolean },
) {
  const p = PLACES[place];
  const start = job.date && job.time ? at(job.date, job.time) : null;
  const { data: id, error } = await db.rpc("create_job", {
    target_company: company,
    new_customer: { name: name(place), phone: "602-555-0142" },
    existing_customer: null,
    new_property: {
      address_line1: p.address_line1,
      city: p.city,
      state: "AZ",
      postal_code: p.postal_code,
      has_spa: false,
    },
    existing_property: null,
    job: {
      status: start ? "scheduled" : "unscheduled",
      scheduled_start: start,
      scheduled_end: start ? new Date(Date.parse(start) + 2 * 3_600_000).toISOString() : null,
      assigned_user_id: job.tech ?? null,
    },
    components: [],
  });
  if (error) throw error;
  const { data: row } = await db.from("job").select("property_id").eq("id", id).single();
  const { error: located } = await db
    .from("property")
    .update({ latitude: p.lat, longitude: p.lng, location_source: "manual" })
    .eq("id", row!.property_id);
  if (located) throw located;
  if (job.fixed) {
    const { error: fixed } = await db.from("job").update({ arrival_fixed: true }).eq("id", id);
    if (fixed) throw fixed;
  }
  return id as string;
}

/** Where an address link's /maps redirect sends this device. */
async function mapsTarget(page: Page, href: string, headers: Record<string, string> = {}) {
  const res = await page.request.get(href, { maxRedirects: 0, headers });
  expect(res.status()).toBe(302);
  return res.headers()["location"] ?? "";
}

/** Customer names on a tech's route, in order. */
async function routeNames(page: Page, tech: string) {
  const labels = await page
    .getByRole("region", { name: tech })
    .getByTestId("stop")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? ""));
  // "8:00 AM, Customer, Leak detection": the time, the customer, the kind of visit.
  return labels.map((l) => l.replace(/^[^,]*, /, "").replace(/, [^,]*$/, ""));
}

test("plan a tech's day, move jobs, suggest times, and give directions", async ({ page }) => {
  test.setTimeout(240_000);
  const owner = await signedInClient(OWNER.email, OWNER.password);
  const { data: who } = await owner.auth.getUser();
  const { data: membership } = await owner
    .from("membership")
    .select("company_id")
    .eq("user_id", who.user!.id)
    .limit(1)
    .single();
  const company = membership!.company_id as string;
  const { data: priya } = await owner
    .from("profile")
    .select("id")
    .eq("email", "priya@demo.leakbook.test")
    .single();
  const tech = priya!.id as string;
  const day = quietDay();

  // Booked in a poor order: Goodyear, far west, between two east-side pools; Scottsdale
  // was promised 2:00 PM.
  const zoo = await makeJob(owner, company, "zoo", { tech, date: day, time: "08:00" });
  await makeJob(owner, company, "goodyear", { tech, date: day, time: "11:00" });
  await makeJob(owner, company, "scottsdale", { tech, date: day, time: "14:00", fixed: true });
  await makeJob(owner, company, "tempe", {});

  // Tall enough that the tray and every tech's route are on screen together (for dragging).
  await page.setViewportSize({ width: 1400, height: 2400 });
  await signIn(page, OWNER, "/jobs");
  await page.goto(`/schedule?view=day&date=${day}&tech=all`);
  const route = page.getByRole("region", { name: "Priya Shah" });
  await expect(route.getByTestId("stop")).toHaveCount(3);
  expect(await routeNames(page, "Priya Shah")).toEqual([
    name("zoo"),
    name("goodyear"),
    name("scottsdale"),
  ]);
  await expect(route.getByText(/^3 stops · .* driving$/)).toBeVisible();
  // One block of touching tiles (docs/design/2026-10-21-schedule-tile.md): the drive to each
  // stop is a chip on its tile, read as "N minute drive", and the drive home is the block's
  // last line; no drive lines between the stops.
  await expect(route.getByTestId("stop-block")).toHaveCount(1);
  await expect(route.getByRole("img", { name: /^\d+ minute drive$/ }).first()).toBeVisible();
  await expect(route.getByTestId("drive-home")).toHaveText(
    /^\d+ (min|hr).* back (to the shop|home)$/,
  );
  await expect(route.getByText(/ min (drive|from the shop|from home)$/)).toHaveCount(0);

  // 1. Optimize (owner, 2026-10-20: was Plan Route): Goodyear no longer sits between the
  //    east-side stops, and the promised 2:00 PM stays. The result is a banner at the top of
  //    the screen.
  //    The new order shows at once and the banner has Undo (owner, 2026-10-22: "Make Optimize
  //    show the new order at once, with Undo"); Undo puts the old order back.
  const booked = await routeNames(page, "Priya Shah");
  await route.getByRole("button", { name: "Optimize" }).click();
  const banner = page.getByTestId("top-banner");
  await expect(banner).toContainText(/^Optimized · .* (less driving|driving)/);
  await expect(page.getByRole("status").filter({ has: banner })).toHaveCount(1);
  expect((await routeNames(page, "Priya Shah")).indexOf(name("goodyear"))).not.toBe(1);
  await banner.getByRole("button", { name: "Undo" }).click();
  await expect(banner).toContainText("Put back as it was.");
  await expect.poll(() => routeNames(page, "Priya Shah")).toEqual(booked);
  await route.getByRole("button", { name: "Optimize" }).click();
  await expect(banner).toContainText(/^Optimized · /);
  // Optimized again, the order stays: it says so, naming the promised 2:00 PM that kept its
  // place (owner, 2026-10-24: say why stops stay), with nothing to undo.
  await route.getByRole("button", { name: "Optimize" }).click();
  await expect(banner).toContainText("No change");
  await expect(banner).toContainText(
    "1 stop stayed: time promised to the customer. The rest are already in the best order.",
  );
  await expect(banner.getByRole("button", { name: "Undo" })).toHaveCount(0);
  // A tap puts it away.
  await banner.click();
  await expect(banner).toHaveCount(0);
  await expect(
    route.getByRole("article", { name: `2:00 PM, ${name("scottsdale")}` }),
  ).toBeVisible();
  const planned = await routeNames(page, "Priya Shah");
  expect(planned).toHaveLength(3);
  expect(planned.indexOf(name("goodyear"))).not.toBe(1);
  await expect(route.getByRole("link", { name: "Open Route in Maps" })).toHaveAttribute(
    "href",
    /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1/,
  );

  // 2. Move… from the tray: first stop of Priya's day.
  const tray = page.getByTestId("tray");
  const tempe = tray.getByTestId("tray-job").filter({ hasText: name("tempe") });
  // The card's actions are behind "…" (owner, 2026-10-18: shorter cards).
  await tempe.getByRole("button", { name: `Actions for ${name("tempe")}` }).click();
  await page
    .getByRole("dialog", { name: name("tempe") })
    .getByRole("button", { name: "Move…" })
    .click();
  const sheet = page.getByRole("dialog", { name: `Move ${name("tempe")}` });
  await sheet.getByLabel("Tech").selectOption({ label: "Priya Shah" });
  await sheet.getByLabel("Day").fill(day);
  await sheet.getByLabel("Place in the route").selectOption({ label: "First stop" });
  await sheet.getByRole("button", { name: "Move", exact: true }).click();
  await expect(page.getByText("Moved.", { exact: true })).toBeVisible();
  await expect(route.getByTestId("stop")).toHaveCount(4);
  expect((await routeNames(page, "Priya Shah"))[0]).toBe(name("tempe"));
  await expect(tray.getByTestId("tray-job").filter({ hasText: name("tempe") })).toHaveCount(0);

  // 3. Drag it back to the tray: off the schedule.
  const grip = route.getByRole("button", { name: `Drag ${name("tempe")}` });
  // The techs sit side by side in a row that slides sideways (owner, 2026-10-21): bring
  // Priya's column into view first, as a person would.
  await grip.scrollIntoViewIfNeeded();
  const box = (await grip.boundingBox())!;
  const target = (await tray.getByRole("heading", { name: /^Needs a Time/ }).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y - 20, { steps: 5 });
  await page.mouse.move(target.x + 40, target.y + target.height / 2, { steps: 15 });
  // The box lights up while the card is over it (owner, 2026-10-21: "I can't drag jobs back
  // into the 'Needs a Time' box").
  await expect(tray).toHaveAttribute("data-drop-over", "");
  await page.mouse.up();
  await expect(tray).not.toHaveAttribute("data-drop-over");
  await expect(page.getByText("Taken off the schedule.")).toBeVisible();
  await expect(route.getByTestId("stop")).toHaveCount(3);
  await expect(tray.getByTestId("tray-job").filter({ hasText: name("tempe") })).toHaveCount(1);

  // 3b. Taking a job away from its tech puts it in Needs a Time, keeping its booked time.
  // Move… is in the card's menu (docs/design/2026-10-21-schedule-card.md): right-click.
  // Bring Priya's column back into view first: a scroll that lands after the menu opens
  // closes it, as scrolling the page under any menu does.
  const zooLine = route
    .getByRole("article", { name: new RegExp(name("zoo")) })
    .getByTestId("stop-line");
  await zooLine.scrollIntoViewIfNeeded();
  await zooLine.click({ button: "right" });
  // The kind of visit is off the tile: it's the menu title's first line.
  await expect(page.getByRole("menu")).toHaveAccessibleName(
    new RegExp(`^(Leak detection|Repair|Maintenance|Pool inspection), ${name("zoo")}`),
  );
  await page.getByRole("menu").getByRole("menuitem", { name: "Move…" }).click();
  const zooSheet = page.getByRole("dialog", { name: `Move ${name("zoo")}` });
  await zooSheet.getByLabel("Tech").selectOption({ label: "Nobody yet (waits in Needs a Time)" });
  await zooSheet.getByRole("button", { name: "Move", exact: true }).click();
  await expect(page.getByText(/^No tech yet, so it’s in Needs a Time/)).toBeVisible();
  await expect(route.getByTestId("stop")).toHaveCount(2);
  await expect(tray.getByTestId("tray-job").filter({ hasText: name("zoo") })).toContainText(
    /No tech yet · booked .* at \d/,
  );

  // 4. Suggest Times fits it into the routes already planned this week; pick the best.
  const card = tray.getByTestId("tray-job").filter({ hasText: name("tempe") });
  await card.getByRole("button", { name: `Actions for ${name("tempe")}` }).click();
  await page
    .getByRole("dialog", { name: name("tempe") })
    .getByRole("button", { name: "Suggest Times" })
    .click();
  // The suggestions open in a sheet.
  const list = page
    .getByRole("dialog", { name: "Suggested Times" })
    .getByRole("list", { name: "Suggested times" });
  await expect(list.getByRole("listitem").first()).toContainText(/Adds (no driving|.* of driving)/);
  await list
    .getByRole("button", { name: /^Schedule / })
    .first()
    .click();
  await expect(page.getByText("Moved.", { exact: true })).toBeVisible();
  await expect(tray.getByTestId("tray-job").filter({ hasText: name("tempe") })).toHaveCount(0);

  // 5. The job's pool has directions to its spot (Google Maps off Apple devices).
  await page.goto(`/jobs/${zoo}`);
  // The address opens the pool's details; the pin beside it opens Maps (owner, 2026-10-20).
  const pin = page.getByTestId("pool-row").getByRole("link", { name: "Open in Maps" });
  await expect(pin).toHaveAttribute("href", /^\/maps\?to=455\+N\+Galvin/);
  const href = (await pin.getAttribute("href"))!;
  expect(await mapsTarget(page, href)).toMatch(
    /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=33\.45006%2C-111\.94886/,
  );
  // An iPhone gets Apple Maps; a device set to Google Maps (More) gets Google, every time.
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15";
  expect(await mapsTarget(page, href, { "user-agent": IPHONE })).toMatch(
    /^https:\/\/maps\.apple\.com\/\?daddr=33\.45006%2C-111\.94886/,
  );
  expect(await mapsTarget(page, href, { "user-agent": IPHONE, cookie: "lb_maps=google" })).toMatch(
    /^https:\/\/www\.google\.com\/maps\//,
  );

  // 6. The access notes are edited right under the address (owner, 2026-10-20), and only they
  //    change.
  const access = page.getByTestId("access-notes-row");
  await access.getByRole("button").click();
  const notes = page.getByRole("dialog", { name: "Access Notes" });
  const field = notes.getByLabel("Access notes");
  const was = await field.inputValue();
  await field.fill("Gate code 4321. Dog in the yard.");
  await notes.getByRole("button", { name: "Save" }).click();
  await expect(notes).toHaveCount(0);
  await expect(access).toContainText("Gate code 4321. Dog in the yard.");
  await expect(page.getByTestId("pool-row")).toContainText("455 N Galvin");
  // Put it back as it was.
  await access.getByRole("button").click();
  await notes.getByLabel("Access notes").fill(was);
  await notes.getByRole("button", { name: "Save" }).click();
  await expect(access).toContainText(was || "Add Access Notes");
});

test("on a phone, a stop drags by its grip to another place in the day", async ({ browser }) => {
  test.setTimeout(180_000);
  const owner = await signedInClient(OWNER.email, OWNER.password);
  const { data: who } = await owner.auth.getUser();
  const { data: membership } = await owner
    .from("membership")
    .select("company_id")
    .eq("user_id", who.user!.id)
    .limit(1)
    .single();
  const company = membership!.company_id as string;
  const { data: priya } = await owner
    .from("profile")
    .select("id")
    .eq("email", "priya@demo.leakbook.test")
    .single();
  const tech = priya!.id as string;
  const day = quietDay();
  await makeJob(owner, company, "zoo", { tech, date: day, time: "08:00" });
  await makeJob(owner, company, "scottsdale", { tech, date: day, time: "10:00" });
  await makeJob(owner, company, "tempe", { tech, date: day, time: "12:00" });

  // An iPhone-sized touch screen (owner, 2026-10-20: "bring back drag/drop on mobile").
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 3,
  });
  const page = await context.newPage();
  await signIn(page, OWNER, "/jobs");
  const url = `/schedule?view=day&date=${day}&tech=${tech}`;
  await page.goto(url);
  const route = page.getByRole("region", { name: "Priya Shah" });
  await expect(route.getByTestId("stop")).toHaveCount(3);
  // The tile (docs/design/2026-10-21-schedule-tile.md): the stop number, the customer, then the
  // drive chip, the time and the street only; the kind of visit is in its menu's title, and
  // Move… is in the menu ("⋯"), not on the tile.
  const tempe = route.getByRole("article", { name: `12:00 PM, ${name("tempe")}` });
  await expect(tempe.getByTestId("stop-line")).toContainText(/12:00 PM\s?· 3500 S Rural Rd/);
  await expect(tempe).not.toContainText("Leak detection");
  await expect(tempe).not.toContainText("85282");
  await expect(tempe.getByRole("button", { name: "Move…" })).toHaveCount(0);
  await expect(tempe.getByRole("button", { name: /^More: / })).toBeVisible();
  const grip = tempe.getByRole("button", { name: `Drag ${name("tempe")}` });
  await expect(grip).toBeVisible();
  const grip44 = (await grip.boundingBox())!;
  expect(grip44.width).toBeGreaterThanOrEqual(44);
  expect(grip44.height).toBeGreaterThanOrEqual(44);

  // A plain drag on the tile scrolls the page; it doesn't pick the job up (owner, 2026-10-21:
  // "I can't scroll on a Scheduling tile"). The tile and the grip leave panning to the browser
  // (owner, 2026-10-22: a flick that starts on the grip scrolls too), and a finger dragged up
  // its body moves nothing.
  // (Headless Chromium here doesn't scroll the page for a synthesized touch gesture anywhere,
  // even on the title, so the scroll itself isn't measured.)
  const body0 = tempe.getByTestId("stop-line");
  await body0.evaluate((el) => el.scrollIntoView({ block: "center" }));
  expect(await body0.evaluate((el) => getComputedStyle(el).touchAction)).not.toBe("none");
  expect(await grip.evaluate((el) => getComputedStyle(el).touchAction)).not.toBe("none");
  {
    const b = (await body0.boundingBox())!;
    const cdp = await context.newCDPSession(page);
    const x = b.x + b.width / 3;
    const y = b.y + b.height / 2;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i++)
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: y - i * 20 }],
      });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
    await page.waitForTimeout(600);
    await expect(page.getByText("Moved.", { exact: true })).toHaveCount(0);
    expect((await routeNames(page, "Priya Shah"))[2]).toBe(name("tempe"));
    await expect(route.locator("[data-testid=stop].invisible")).toHaveCount(0);
  }

  // A tap on the card's body doesn't open the job (owner, 2026-10-21: "I find myself
  // accidentally opening jobs all the time"); only the customer's name does.
  await tempe.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const body = (await tempe.getByTestId("stop-line").boundingBox())!;
  // Its lower leading corner, by the stop number: well away from the name (a phone's touch
  // adjustment gives a tap right beside a link to the link, as it should).
  await page.touchscreen.tap(body.x + 20, body.y + body.height - 6);
  await page.waitForTimeout(600);
  expect(new URL(page.url()).pathname).toBe("/schedule");
  await expect(page.getByRole("menu")).toHaveCount(0);

  // The first and last stops on screen together (touch points are in the viewport).
  await route
    .getByTestId("stop")
    .nth(1)
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  const first = (await route.getByTestId("stop").first().boundingBox())!;
  const from = (await grip.boundingBox())!;
  const cdp = await context.newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  const x = from.x + from.width / 2;
  const y0 = from.y + from.height / 2;
  const y1 = first.y + 8;
  const unmoved = async () => {
    await page.waitForTimeout(600);
    await expect(page.getByText("Moved.", { exact: true })).toHaveCount(0);
    expect((await routeNames(page, "Priya Shah"))[2]).toBe(name("tempe"));
    await expect(route.locator("[data-testid=stop].invisible")).toHaveCount(0);
  };

  // A flick that starts on the grip scrolls; it never moves the job (owner, 2026-10-22: "It's
  // slightly too easy to slide jobs around in the schedule when flicking to scroll"): the
  // finger is past the 8 px slop before it has rested there.
  await touch("touchStart", x, y0);
  for (let i = 1; i <= 8; i++) await touch("touchMove", x, y0 + ((y1 - y0) * i) / 8);
  await touch("touchEnd");
  await unmoved();

  // A finger that lands on the grip while the page is still gliding only stops it, however
  // long it then rests.
  await page.evaluate(() => document.dispatchEvent(new Event("scroll")));
  await touch("touchStart", x, y0);
  await page.waitForTimeout(250);
  for (let i = 1; i <= 8; i++) {
    await touch("touchMove", x, y0 + ((y1 - y0) * i) / 8);
    await page.waitForTimeout(16);
  }
  await touch("touchEnd");
  await unmoved();

  // Rested on the grip a moment (no hold: about a tenth of a second), it lifts; then drag it
  // above the first stop (touch events, as a finger).
  await touch("touchStart", x, y0);
  await page.waitForTimeout(250);
  for (let i = 1; i <= 20; i++) {
    await touch("touchMove", x, y0 + ((y1 - y0) * i) / 20);
    await page.waitForTimeout(16);
  }
  await touch("touchEnd");
  await expect(page.getByText("Moved.", { exact: true })).toBeVisible();
  expect((await routeNames(page, "Priya Shah"))[0]).toBe(name("tempe"));
  // A drag from the grip isn't a swipe to the next day.
  expect(new URL(page.url()).searchParams.get("date")).toBe(day);
  // Nothing stays lifted: the page scrolls again after the drop.
  await expect(route.locator("[data-testid=stop].invisible")).toHaveCount(0);
  // The customer's name opens the job.
  const open = route.getByRole("link", { name: name("tempe"), exact: true });
  await open.scrollIntoViewIfNeeded();
  await open.tap();
  await page.waitForURL(/\/jobs\/[0-9a-f-]+$/);
  await context.close();
});

test("a dropped stop lands with its time at once while the move saves", async ({ browser }) => {
  // Owner, 2026-11-30: "drop it in the place smoothly and let that calculate in the
  // background". The server's answer is held back here; the board doesn't wait for it.
  test.setTimeout(180_000);
  const owner = await signedInClient(OWNER.email, OWNER.password);
  const { data: who } = await owner.auth.getUser();
  const { data: membership } = await owner
    .from("membership")
    .select("company_id")
    .eq("user_id", who.user!.id)
    .limit(1)
    .single();
  const company = membership!.company_id as string;
  const { data: priya } = await owner
    .from("profile")
    .select("id")
    .eq("email", "priya@demo.leakbook.test")
    .single();
  const tech = priya!.id as string;
  const day = quietDay();
  await makeJob(owner, company, "zoo", { tech, date: day, time: "08:00" });
  await makeJob(owner, company, "scottsdale", { tech, date: day, time: "10:00" });
  await makeJob(owner, company, "tempe", { tech, date: day, time: "12:00" });
  await makeJob(owner, company, "goodyear", { tech, date: day, time: "14:00" });

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await signIn(page, OWNER, "/jobs");
  await page.goto(`/schedule?view=day&date=${day}&tech=${tech}`);
  const route = page.getByRole("region", { name: "Priya Shah" });
  await expect(route.getByTestId("stop")).toHaveCount(4);

  let release: () => void = () => {};
  const answered = new Promise<void>((done) => (release = done));
  await page.route("**/schedule**", async (r) => {
    if (r.request().method() === "POST" && r.request().headers()["next-action"]) await answered;
    await r.continue();
  });

  // Tempe (third) up to first, by its grip.
  const tempe = route.getByRole("article", { name: new RegExp(name("tempe")) });
  await route
    .getByTestId("stop")
    .nth(1)
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  // A finger landing just after a scroll only stops it, so let the page settle first.
  // (Headless Chromium's touch screen lifts nothing before its first tap; the test above taps
  // first too.)
  const title = (await page.getByRole("heading", { name: "Priya Shah" }).boundingBox())!;
  await page.touchscreen.tap(title.x + title.width + 40, title.y + title.height / 2);
  await page.waitForTimeout(600);
  const first = (await route.getByTestId("stop").first().boundingBox())!;
  const from = (await tempe.getByRole("button", { name: `Drag ${name("tempe")}` }).boundingBox())!;
  const cdp = await context.newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  const x = from.x + from.width / 2;
  const y0 = from.y + from.height / 2;
  await touch("touchStart", x, y0);
  await page.waitForTimeout(250);
  for (let i = 1; i <= 20; i++) {
    await touch("touchMove", x, y0 + (first.y + 8 - y0) * (i / 20));
    await page.waitForTimeout(16);
  }
  await touch("touchEnd");

  // Still saving: Tempe is first and shows a time worked out in the browser, not "No time".
  await expect.poll(async () => (await routeNames(page, "Priya Shah"))[0]).toBe(name("tempe"));
  await expect(page.getByText("Moved.", { exact: true })).toHaveCount(0);
  const label = (await route.getByTestId("stop").first().getAttribute("aria-label")) ?? "";
  expect(label).toMatch(/^\d{1,2}:\d{2}\s?[AP]M, /);
  // Only the drives the move changed wait for the server: the zoo's (now after Tempe) does;
  // Scottsdale's (still after the zoo) shows.
  const chip = (p: Place) =>
    route.getByRole("article", { name: new RegExp(name(p)) }).getByTestId("drive-chip");
  await expect(chip("scottsdale")).not.toHaveClass(/invisible/);
  await expect(chip("zoo")).toHaveClass(/invisible/);
  await page.waitForTimeout(500);
  await expect(page.getByText("Moved.", { exact: true })).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("dropped-while-saving.png") });

  // The server's answer: saved, and every chip shows.
  release();
  await expect(page.getByText("Moved.", { exact: true })).toBeVisible();
  await expect(route.locator("[data-testid=drive-chip].invisible")).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("dropped-saved.png") });
  await context.close();
});

test("on a phone, Needs a Time is one row that opens its jobs in a sheet", async ({ browser }) => {
  // Owner, 2026-10-25: Needs a Time "feels very big"; picked one row with a count and a sheet.
  test.setTimeout(120_000);
  const owner = await signedInClient(OWNER.email, OWNER.password);
  const { data: who } = await owner.auth.getUser();
  const { data: membership } = await owner
    .from("membership")
    .select("company_id")
    .eq("user_id", who.user!.id)
    .limit(1)
    .single();
  const company = membership!.company_id as string;
  await makeJob(owner, company, "tempe", {});

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await signIn(page, OWNER, "/jobs");
  await page.goto(`/schedule?view=day&date=${quietDay()}`);
  const tray = page.getByTestId("tray");
  const row = tray.getByTestId("tray-row");
  await expect(row).toBeVisible();
  // One row: no cards in the page, and no taller than a list row.
  await expect(tray.getByTestId("tray-job")).toHaveCount(0);
  expect((await tray.boundingBox())!.height).toBeLessThan(60);
  await row.tap();
  const sheet = page.getByRole("dialog", { name: /^Needs a Time/ });
  const job = sheet.getByTestId("tray-sheet-job").filter({ hasText: name("tempe") });
  await expect(job).toHaveCount(1);
  await job.getByRole("button", { name: `Actions for ${name("tempe")}` }).tap();
  await expect(page.getByRole("button", { name: "Move…" })).toBeVisible();
  await context.close();
});

test("a stop's tile drags from anywhere on it: a mouse past 6 px, a finger after a hold", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const owner = await signedInClient(OWNER.email, OWNER.password);
  const { data: who } = await owner.auth.getUser();
  const { data: membership } = await owner
    .from("membership")
    .select("company_id")
    .eq("user_id", who.user!.id)
    .limit(1)
    .single();
  const company = membership!.company_id as string;
  const { data: priya } = await owner
    .from("profile")
    .select("id")
    .eq("email", "priya@demo.leakbook.test")
    .single();
  const tech = priya!.id as string;
  const day = quietDay();
  // This run's stops on Priya's day, in order (another run may have left some on it).
  const mine = async (p: Page) =>
    (await routeNames(p, "Priya Shah")).filter((n) => n.endsWith(RUN));
  await makeJob(owner, company, "zoo", { tech, date: day, time: "08:00" });
  await makeJob(owner, company, "scottsdale", { tech, date: day, time: "10:00" });
  await makeJob(owner, company, "tempe", { tech, date: day, time: "12:00" });

  // A computer (owner, 2026-10-22: press and hold then drag, as Reminders and Things do).
  const desk = await browser.newContext({ viewport: { width: 1400, height: 1400 } });
  const page = await desk.newPage();
  await signIn(page, OWNER, "/jobs");
  await page.goto(`/schedule?view=day&date=${day}&tech=all`);
  const route = page.getByRole("region", { name: "Priya Shah" });
  await expect(route.getByTestId("stop").filter({ hasText: RUN })).toHaveCount(3);
  await route.scrollIntoViewIfNeeded();
  const tempe = route.getByRole("article", { name: new RegExp(name("tempe")) });
  const line = (await tempe.getByTestId("stop-line").boundingBox())!;
  const top = (await route.getByTestId("stop").first().boundingBox())!;
  // A click on the tile's body (by the number, not the name) neither drags nor opens it.
  await page.mouse.click(line.x + 14, line.y + line.height - 6);
  await page.waitForTimeout(400);
  expect(new URL(page.url()).pathname).toBe("/schedule");
  // Pressed on the body and moved: it lifts and the others make room; let go above the first.
  await page.mouse.move(line.x + 14, line.y + line.height / 2);
  await page.mouse.down();
  await page.mouse.move(line.x + 14, line.y + line.height / 2 - 10, { steps: 4 });
  await page.mouse.move(line.x + 14, top.y + 6, { steps: 15 });
  await expect(route.locator("[data-testid=stop].invisible")).toHaveCount(1);
  await page.mouse.up();
  await expect(page.getByText("Moved.", { exact: true })).toBeVisible();
  expect((await mine(page))[0]).toBe(name("tempe"));
  // A press on the name that moves doesn't drag: the name is a link.
  const link = (await route.getByRole("link", { name: name("zoo"), exact: true }).boundingBox())!;
  await page.mouse.move(link.x + 4, link.y + link.height / 2);
  await page.mouse.down();
  await page.mouse.move(link.x + 4, link.y + 60, { steps: 6 });
  await expect(route.locator("[data-testid=stop].invisible")).toHaveCount(0);
  await page.mouse.up();
  await desk.close();

  // A phone: touch and hold the tile's body, then drag; let go above the first stop.
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 3,
  });
  const phone = await context.newPage();
  await signIn(phone, OWNER, "/jobs");
  await phone.goto(`/schedule?view=day&date=${day}&tech=${tech}`);
  const proute = phone.getByRole("region", { name: "Priya Shah" });
  await expect(proute.getByTestId("stop").filter({ hasText: RUN })).toHaveCount(3);
  await proute
    .getByTestId("stop")
    .nth(1)
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  const last = proute.getByTestId("stop").filter({ hasText: RUN }).nth(2);
  const lastName = (await mine(phone))[2]!;
  const b = (await last.getByTestId("stop-line").boundingBox())!;
  const firstBox = (await proute.getByTestId("stop").first().boundingBox())!;
  const cdp = await context.newCDPSession(phone);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  const x = b.x + 20;
  const y0 = b.y + b.height - 8;
  // A slow scroll from the tile isn't a hold (owner, 2026-10-22: "avoid flicks and anything
  // else unintentional"): past the 8 px slop before 0.4 s, the page has the touch, however long
  // the finger then stays.
  await touch("touchStart", x, y0);
  for (let i = 1; i <= 10; i++) {
    await touch("touchMove", x, y0 - i * 3);
    await phone.waitForTimeout(30);
  }
  await phone.waitForTimeout(500);
  await expect(proute.locator("[data-testid=stop].invisible")).toHaveCount(0);
  await touch("touchEnd");
  await phone.waitForTimeout(300);
  expect((await mine(phone))[2]).toBe(lastName);
  await touch("touchStart", x, y0);
  // Held still for half a second: it lifts.
  await phone.waitForTimeout(550);
  await touch("touchMove", x, y0 - 2);
  await expect(proute.locator("[data-testid=stop].invisible")).toHaveCount(1);
  const y1 = firstBox.y + 8;
  for (let i = 1; i <= 20; i++) {
    await touch("touchMove", x, y0 + ((y1 - y0) * i) / 20);
    await phone.waitForTimeout(16);
  }
  await touch("touchEnd");
  await expect(phone.getByText("Moved.", { exact: true })).toBeVisible();
  expect((await mine(phone))[0]).toBe(lastName);
  // The hold opened no menu, the page didn't turn to another day, and nothing stays lifted.
  await expect(phone.getByRole("menu")).toHaveCount(0);
  expect(new URL(phone.url()).searchParams.get("date")).toBe(day);
  await expect(proute.locator("[data-testid=stop].invisible")).toHaveCount(0);
  await cdp.detach();
  await context.close();
});

test("desktop Week shows the work days or all 7, remembered in this browser", async ({ page }) => {
  test.setTimeout(120_000);
  const day = quietDay();
  await page.setViewportSize({ width: 1400, height: 1200 });
  await signIn(page, OWNER, "/jobs");
  await page.goto(`/schedule?view=week&date=${day}&tech=all`);
  const grid = page.getByTestId("week-grid");
  const control = page.getByTestId("week-days-control");
  const days = grid.locator("thead th[scope=col]");
  await expect(control.getByRole("radio", { name: "5 Days" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  // The tech column and Monday to Friday; no narrow "Sat Sun ›" column any more.
  await expect(days).toHaveCount(6);
  await expect(grid.getByRole("button", { name: /^Show / })).toHaveCount(0);
  await control.getByRole("radio", { name: "7 Days" }).click();
  await expect(days).toHaveCount(8);
  await page.reload();
  await expect(control.getByRole("radio", { name: "7 Days" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(days).toHaveCount(8);
  await control.getByRole("radio", { name: "5 Days" }).click();
  await expect(days).toHaveCount(6);
});

test("Today shows a tech's route with directions", async ({ page }) => {
  const owner = await signedInClient(OWNER.email, OWNER.password);
  const { data: who } = await owner.auth.getUser();
  const { data: membership } = await owner
    .from("membership")
    .select("company_id")
    .eq("user_id", who.user!.id)
    .limit(1)
    .single();
  const { data: priya } = await owner
    .from("profile")
    .select("id")
    .eq("email", "priya@demo.leakbook.test")
    .single();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Phoenix" }).format(
    new Date(),
  );
  await makeJob(owner, membership!.company_id as string, "scottsdale", {
    tech: priya!.id as string,
    date: today,
    time: "21:00",
  });

  await signIn(page, OWNER, "/jobs");
  await page.goto(`/today?tech=${priya!.id}`);
  // The title stays "Today": Whose Day names the tech (owner, 2026-12-13).
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
  // No summary line over the day (owner, 2026-10-22: "Get rid of this on all platforms").
  await expect(page.getByTestId("today-summary")).toHaveCount(0);
  // The card at the top for the stop she's on (owner, 2026-10-20): the Live Activity's words and
  // a segment per stop. On My Way and Start are hers to press, so an owner doesn't get them.
  const hero = page.getByTestId("today-hero");
  await expect(hero).toBeVisible();
  await expect(hero).toContainText(/\d+ of \d+/);
  // No clock times on the card (owner, 2026-10-20; gestures.md section 10).
  await expect(hero).not.toContainText(/\d{1,2}:\d{2}\s?(AM|PM)/);
  await expect(hero.getByTestId("hero-progress")).toHaveAttribute("aria-label", /\d+ of \d+/);
  await expect(hero.getByRole("button", { name: /^(On My Way|Start)$/ })).toHaveCount(0);
  // One text button: no car, and an owner's Message is a blank text (gestures.md section 2).
  await expect(hero.getByRole("button", { name: /On My Way/ })).toHaveCount(0);
  await expect(hero.getByRole("link", { name: /On My Way/ })).toHaveCount(0);
  // Each segment of the bar goes to its stop; Back to Now returns (section 1).
  const segments = hero.getByTestId("hero-progress").getByRole("button");
  const count = await segments.count();
  expect(count).toBeGreaterThan(0);
  const current = await segments.evaluateAll((b) =>
    b.findIndex((x) => x.getAttribute("aria-current") === "step"),
  );
  if (count > 1 && current >= 0) {
    const other = current === 0 ? 1 : 0;
    await segments.nth(other).click();
    await expect(hero.getByRole("button", { name: "Back to Now" })).toBeVisible();
    await expect(segments.nth(other)).toHaveAttribute("aria-current", "step");
    // The Left and Right arrow keys move it while the card has focus.
    await hero.focus();
    await page.keyboard.press(other > current ? "ArrowLeft" : "ArrowRight");
    await expect(hero.getByRole("button", { name: "Back to Now" })).toHaveCount(0);
  }
  await expect(hero.getByTestId("hero-start-row")).toHaveCount(0);
  // In the list, that stop is one row marked Now.
  await expect(
    page.getByTestId("today-stop").filter({ has: page.getByText("Now", { exact: true }) }),
  ).toHaveCount(1);
  const stop = page.getByTestId("today-stop").filter({ hasText: name("scottsdale") });
  // Stops are one row except the one you're on (owner, 2026-10-19); a tap opens it.
  const toggle = stop.getByRole("button", { expanded: false });
  if (await toggle.count()) await toggle.first().click();
  await expect(stop.getByRole("button", { name: /^Mark Complete for/ })).toBeVisible();
  const href = (await stop.getByTestId("address-link").getAttribute("href"))!;
  expect(await mapsTarget(page, href)).toMatch(/destination=33\.4919%2C-111\.9236/);
  // The card's Directions replaces the day's route button (owner, 2026-10-20).
  await expect(hero.getByRole("link", { name: /^Directions to / })).toBeVisible();

  // On a computer the day takes the left half, and Today's Map and Activity stay beside it
  // (owner, 2026-10-21). No map service in CI, so the map's box says so.
  await page.setViewportSize({ width: 1400, height: 900 });
  const side = page.getByTestId("today-side");
  await expect(side).toBeVisible();
  await expect(side.getByRole("heading", { name: "Today’s Map" })).toBeVisible();
  await expect(side.getByRole("heading", { name: "Activity" })).toBeVisible();
  await expect(side.getByRole("link", { name: "See All Activity" })).toHaveAttribute(
    "href",
    "/activity",
  );
  const day = (await hero.boundingBox())!;
  const right = (await side.boundingBox())!;
  expect(right.x).toBeGreaterThanOrEqual(day.x + day.width);
  expect(day.width).toBeLessThan(1400 / 2);
  // It stays in view as the stops scroll.
  await page.mouse.wheel(0, 600);
  await expect(side).toBeInViewport();
  // Phones keep one column, with no map beside it.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(side).toBeHidden();
});
