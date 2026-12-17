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
/** The office window: 1440 × 900 CSS pixels, filmed at 2× (see recorder.ts). */
// The office pages at 1440 × 900 CSS pixels, filmed at 1920 × 1200 (zoom 4/3): about the size the
// browser window reaches on screen in the film, and light enough to paint smoothly.
const Z = 4 / 3;
const DESKTOP = { width: 1440 * Z, height: 900 * Z, scale: 1 };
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

/** A share link's path for a customer page, read from the database by job number. */
async function customerLink(kind: "report" | "invoice" | "quote", jobNumber: number) {
  const table = { report: "report", invoice: "invoice", quote: "quote" }[kind];
  const prefix = { report: "r", invoice: "i", quote: "q" }[kind];
  const rows = await sql(`select sl.token from share_link sl
    join ${table} x on x.id = sl.${table}_id
    join job j on j.id = x.job_id
    where j.number = ${jobNumber} and j.company_id = (select id from company where name = 'Canyon State Leak Detections')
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
      await glide(page, 980 * Z, 400 * Z, 10);
      await hold(page, 1200);
      rec.mark("team");
      for (const name of ["Jake Turner", "Luis Ramirez", "Priya Shah", "Tony Tech"]) {
        const b = await page.getByText(name, { exact: true }).first().boundingBox();
        if (b) await glide(page, b.x + b.width / 2, b.y + b.height / 2, 650);
        await hold(page, 450);
      }
      rec.mark("map");
      await glide(page, 1060 * Z, 640 * Z, 900);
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
    },
    play: async (page, rec) => {
      await glide(page, 700 * Z, 230 * Z, 10);
      await hold(page, 1500);
      rec.mark("tray");
      const handle = page.getByRole("button", { name: "Drag Julia Hughes" }).first();
      const from = await handle.boundingBox();
      // Luis's column is the right-most on screen: aim between his second and third stops.
      const grips = await page.evaluate(() =>
        [...document.querySelectorAll('button[aria-label^="Drag "]')]
          .map((g) => g.getBoundingClientRect())
          .filter((r) => r.width > 0 && r.x < window.innerWidth)
          .map((r) => ({ x: r.x, y: r.y, h: r.height })),
      );
      const right = Math.max(...grips.map((g) => g.x));
      const luis = grips.filter((g) => Math.abs(g.x - right) < 4).sort((p, q) => p.y - q.y);
      if (!from || luis.length < 3) throw new Error("No card or column");
      const target = { x: luis[1]!.x - 420, y: (luis[1]!.y + luis[2]!.y) / 2 + luis[1]!.h / 2 };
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
      await page.mouse.move(from.x + 28, from.y + 28, { steps: 4 });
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
      await glide(page, 760 * Z, 320 * Z, 10);
      await hold(page, 1500);
      await glide(page, 520 * Z, 520 * Z, 1200);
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
      await glide(page, 600 * Z, 380 * Z, 10);
      await hold(page, 1400);
      const first = page.locator("table a, [role=row] a").first();
      rec.mark("open");
      await clickOn(page, first, { ms: 900 });
      await settle(page, 1500);
      rec.mark("invoice");
      await glide(page, 820 * Z, 420 * Z, 900);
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
      await glide(page, 300 * Z, 360 * Z, 10);
      await hold(page, 1200);
      await glide(page, 300 * Z, 380 * Z, 800);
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
      await glide(page, 260 * Z, 200 * Z, 10);
      await hold(page, 1500);
      await glide(page, 740 * Z, 520 * Z, 1000);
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
  if (!phone)
    await ctx.addInitScript(() => {
      const zoom = () => (document.documentElement.style.zoom = String(4 / 3));
      if (document.documentElement) zoom();
      document.addEventListener("DOMContentLoaded", zoom);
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
    { slow: SLOW, pointerScale: scene.phone ? 1 : 2880 / DESKTOP.width },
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
