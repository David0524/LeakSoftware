// The demo film's website recordings (docs/plans/demo-video.md): the office side on a computer,
// signed in as the demo shop's owner (Canyon State Leak Detections, Dana Owner), and the pages
// a homeowner opens on a phone. Real screen recordings, not stills: see recorder.ts.
//
//   NODE_USE_ENV_PROXY=1 node demo/capture-web.ts [scene…]      # all scenes, or the ones named
//
// Writes build/demo/web/<scene>.mp4 and <scene>.json (named moments). Against
// https://sundeckpro.com (the dev project). The dispatch scene really moves one of the demo
// shop's jobs and optimizes a tech's day; `pnpm demo:reset -- --apply` puts the shop back.
// Nothing is sent to anyone.

import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import { chromePath } from "../src/chrome.ts";
import { Recording, clickOn, glide, hold, pointerTrack, smoothScroll } from "./recorder.ts";

const root = join(import.meta.dirname, "..");
const repo = join(root, "..", "..");
const out = join(root, "build", "demo", "web");
mkdirSync(out, { recursive: true });
const dev = JSON.parse(readFileSync(join(repo, "config", "supabase-dev.json"), "utf8")) as {
  webUrl: string;
};
const BASE = process.env.CAPTURE_BASE_URL ?? dev.webUrl;
const OWNER = { email: "owner@demo.leakbook.test", password: "leakbook-demo" };
// The office pages at 1440 × 900 CSS pixels, filmed at 2× (2880 × 1800). Not CSS zoom: a zoomed
// page scales a drag's offset, so the dragged card ran ahead of the pointer.
const DESKTOP = { width: 1440, height: 900, scale: 2 };
// Filmed this many times slower and played back at speed (recorder.ts).
const SLOW = Number(process.env.DEMO_SLOW ?? 3);
const PHONE = { width: 402, height: 874, scale: 3 };

interface Scene {
  name: string;
  phone?: boolean;
  signedIn?: boolean;
  path: string | (() => Promise<string>);
  /** Before recording starts (not filmed). */
  prepare?: (page: Page) => Promise<void>;
  play: (page: Page, rec: Recording) => Promise<void>;
}

const settle = async (page: Page, ms = 1200) => {
  await page.waitForLoadState("networkidle").catch(() => {});
  await hold(page, ms);
};

async function hideDock(page: Page) {
  const min = page.getByRole("button", { name: "Minimize" });
  if (await min.count())
    await min
      .first()
      .click()
      .catch(() => {});
  await hold(page, 300);
}

/** A share link's path for a customer page, read from the database by job number. The demo shop
 * is found by its owner's login, as `pnpm demo:reset` finds it: its name can change. */
async function customerLink(kind: "report" | "invoice" | "quote", jobNumber: number) {
  const table = { report: "report", invoice: "invoice", quote: "quote" }[kind];
  const prefix = { report: "r", invoice: "i", quote: "q" }[kind];
  const rows = await sql(`select sl.token from share_link sl
    join ${table} x on x.id = sl.${table}_id
    join job j on j.id = x.job_id
    where j.number = ${jobNumber} and j.company_id = (select m.company_id from membership m
      join auth.users u on u.id = m.user_id
      where u.email = 'owner@demo.leakbook.test' and m.role = 'owner' and m.deleted_at is null
      order by m.created_at limit 1)
      and sl.revoked_at is null order by sl.created_at desc limit 1`);
  if (!rows.length) throw new Error(`No ${kind} link for job #${jobNumber}`);
  return `/${prefix}/${(rows[0] as { token: string }).token}`;
}

async function sql(query: string): Promise<unknown[]> {
  const ref = JSON.parse(
    readFileSync(join(repo, "config", "supabase-dev.json"), "utf8"),
  ).projectRef;
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer injected-by-proxy" },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`SQL ${res.status}: ${await res.text()}`);
  return (await res.json()) as unknown[];
}

/** Tomorrow in the shop's time zone, as YYYY-MM-DD. */
const tomorrow = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Phoenix" }).format(
    new Date(Date.now() + 86400000),
  );

const JOB = Number(process.env.DEMO_JOB ?? 11152);

const scenes: Scene[] = [
  {
    // Managing techs: the office's Today, every tech's stop right now, and the day's map.
    name: "office-today",
    signedIn: true,
    path: "/today",
    play: async (page, rec) => {
      await glide(page, 980, 400, 10);
      await hold(page, 1200);
      rec.mark("team");
      for (const name of ["Jake Turner", "Luis Ramirez", "Priya Shah", "Tony Tech"]) {
        const b = await page.getByText(name, { exact: true }).first().boundingBox();
        if (b) await glide(page, b.x + b.width / 2, b.y + b.height / 2, 650);
        await hold(page, 450);
      }
      rec.mark("map");
      await glide(page, 1060, 640, 900);
      await hold(page, 2200);
    },
  },
  {
    // Routes, on tomorrow's board: drop a waiting job onto Luis's day, then Optimize his route.
    name: "office-dispatch",
    signedIn: true,
    path: `/schedule?view=day&date=${tomorrow()}`,
    prepare: async (page) => {
      await hold(page, 3000);
      // Luis's column to the middle of the board, so the drop never nears the edge (where the
      // board scrolls by itself).
      await page.evaluate(() => {
        const grip = [...document.querySelectorAll('button[aria-label^="Drag "]')].at(-1);
        let box = grip?.parentElement ?? null;
        while (box && !(box.scrollWidth > box.clientWidth + 8)) box = box.parentElement;
        if (!box) return;
        // Visible ones only, as Playwright counts them for the Optimize click below.
        const cols = [...box.querySelectorAll("button")].filter(
          (b) => b.textContent === "Optimize" && b.getBoundingClientRect().width > 0,
        );
        const luis = cols[2]?.getBoundingClientRect();
        if (luis) box.scrollLeft += luis.left + luis.width / 2 - window.innerWidth * 0.45;
      });
      await hold(page, 800);
    },
    play: async (page, rec) => {
      await glide(page, 700, 230, 10);
      await hold(page, 1500);
      rec.mark("tray");
      const handle = page.getByRole("button", { name: "Drag Julia Hughes" }).first();
      const from = await handle.boundingBox();
      // Luis's column (the third Optimize button's): aim between his second and third stops (the
      // pointer holds the card by its grip, at its right end).
      const luis = await page.evaluate(() => {
        const opt = [...document.querySelectorAll("button")].filter(
          (b) => b.textContent === "Optimize" && b.getBoundingClientRect().width > 0,
        )[2];
        const col = opt?.getBoundingClientRect();
        if (!col) return [];
        return [...document.querySelectorAll('button[aria-label^="Drag "]')]
          .map((g) => g.getBoundingClientRect())
          .filter((r) => r.width > 0 && r.x > col.left && r.x < col.left + 400)
          .map((r) => ({ x: r.x, y: r.y, h: r.height }))
          .sort((p, q) => p.y - q.y);
      });
      if (!from || luis.length < 3) throw new Error("No card or column");
      const target = { x: luis[1]!.x - 24, y: (luis[1]!.y + luis[2]!.y) / 2 + luis[1]!.h / 2 };
      await glide(page, from.x + from.width / 2, from.y + from.height / 2, 900);
      await hold(page, 300);
      rec.mark("drag");
      pointerTrack(page).push({
        t: Date.now(),
        x: from.x + from.width / 2,
        y: from.y + from.height / 2,
        down: true,
      });
      await page.mouse.down();
      // A small first move starts the drag (dnd-kit waits for a few pixels).
      await glide(page, from.x + from.width / 2 + 12, from.y + from.height / 2 + 8, 120);
      await glide(page, target.x, target.y, 1500);
      await hold(page, 400);
      await page.mouse.up();
      rec.mark("dropped");
      await settle(page, 5000);
      rec.mark("optimize");
      await clickOn(page, page.getByRole("button", { name: "Optimize", exact: true }).nth(2));
      await hold(page, 1500);
      const dialog = page.getByRole("dialog");
      if (await dialog.count()) {
        const go = dialog.getByRole("button", { name: /Optimize/ }).last();
        if (await go.count()) await clickOn(page, go);
      }
      await hold(page, 9000);
      rec.mark("optimized");
      await hold(page, 3000);
    },
  },
  {
    // The week at a glance.
    name: "office-week",
    signedIn: true,
    path: "/schedule?view=week",
    play: async (page) => {
      await glide(page, 760, 320, 10);
      await hold(page, 1500);
      await glide(page, 520, 520, 1200);
      await hold(page, 800);
      await smoothScroll(page, 260, 1600);
      await hold(page, 1800);
    },
  },
  {
    // Billing in the office: what's come in, then the invoice the tech was paid on site.
    name: "office-invoices",
    signedIn: true,
    path: "/invoices",
    play: async (page, rec) => {
      await glide(page, 600, 380, 10);
      await hold(page, 1400);
      const first = page.locator("table a, [role=row] a").first();
      rec.mark("open");
      await clickOn(page, first, { ms: 900 });
      await settle(page, 1500);
      rec.mark("invoice");
      await glide(page, 820, 420, 900);
      await hold(page, 1200);
      await smoothScroll(page, 320, 1600);
      await hold(page, 2200);
    },
  },
  {
    name: "office-dashboard",
    signedIn: true,
    path: "/dashboard",
    play: async (page) => {
      await glide(page, 300, 360, 10);
      await hold(page, 1200);
      await glide(page, 300, 380, 800);
      await hold(page, 800);
      await smoothScroll(page, 420, 1800);
      await hold(page, 2000);
    },
  },
  {
    name: "office-messages",
    signedIn: true,
    path: "/messages",
    play: async (page) => {
      await glide(page, 260, 200, 10);
      await hold(page, 1500);
      await glide(page, 740, 520, 1000);
      await hold(page, 3000);
    },
  },
  // What the homeowner gets, on their own phone.
  {
    name: "customer-report",
    phone: true,
    path: () => customerLink("report", JOB),
    play: async () => {},
  },
  {
    name: "customer-invoice",
    phone: true,
    path: () => customerLink("invoice", JOB),
    play: async () => {},
  },
];

async function context(phone: boolean, signedIn: boolean): Promise<BrowserContext> {
  const browser = await chromium.launch({
    executablePath: chromePath(),
    proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined,
  });
  const size = phone ? PHONE : DESKTOP;
  const ctx = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: size.scale,
    isMobile: phone,
    hasTouch: phone,
    timezoneId: "America/Phoenix",
    locale: "en-US",
    ignoreHTTPSErrors: true,
  });
  if (signedIn) {
    const page = await ctx.newPage();
    await page.goto(`${BASE}/sign-in`);
    await page.getByLabel("Email").fill(OWNER.email);
    await page.getByLabel("Password", { exact: true }).fill(OWNER.password);
    await page.getByRole("button", { name: "Sign In", exact: true }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/sign-in"), { timeout: 30000 });
    await page.close();
  }
  return ctx;
}

const wanted = process.argv.slice(2);
for (const scene of scenes.filter((s) => !wanted.length || wanted.includes(s.name))) {
  const ctx = await context(!!scene.phone, !!scene.signedIn);
  const page = await ctx.newPage();
  const path = typeof scene.path === "string" ? scene.path : await scene.path();
  await page.goto(`${BASE}${path}`);
  await settle(page, 2500);
  if (scene.signedIn) await hideDock(page);
  await scene.prepare?.(page);
  if (scene.phone) {
    // A customer page is a document: one tall picture at the phone's 3×, scrolled in the film.
    await page.screenshot({ path: join(out, `${scene.name}.png`), fullPage: true });
    console.log(`${scene.name}: ${join(out, `${scene.name}.png`)}`);
    await ctx.browser()?.close();
    continue;
  }
  const size = scene.phone ? PHONE : DESKTOP;
  const rec = await Recording.start(
    page,
    scene.name,
    { width: size.width * size.scale, height: size.height * size.scale },
    // The film draws the window's page at 2880 px wide.
    { slow: SLOW, pointerScale: scene.phone ? 1 : DESKTOP.scale },
  );
  try {
    await scene.play(page, rec);
    const file = await rec.save(out);
    console.log(`${scene.name}: ${file}`);
  } catch (e) {
    await page.screenshot({ path: join(out, `${scene.name}-failed.png`) });
    console.error(`${scene.name} failed:`, e);
  }
  await ctx.browser()?.close();
}
