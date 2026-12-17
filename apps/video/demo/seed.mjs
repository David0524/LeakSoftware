// Readies the demo shop (Canyon State Leak Detections, dev project) for the demo film's
// recordings (docs/plans/demo-video.md), through the Management API like scripts/demo-reset.mjs.
// Run `pnpm demo:reset -- --apply` first, so today's route is fresh.
//
//   NODE_USE_ENV_PROXY=1 node demo/seed.mjs            # dry run: prints the SQL
//   NODE_USE_ENV_PROXY=1 node demo/seed.mjs --apply    # before filming
//   NODE_USE_ENV_PROXY=1 node demo/seed.mjs --undo     # after filming
//
// --apply: a stand-in company number (+1 602-555-0147, a number reserved for fiction), so the
// apps show texting as working: the On My Way sheet and the message composer. Nothing is sent
// in the film. And a text thread with the customer of Jake's last stop today (Cindy Barnes):
// how she asked for the visit, the office's answer, Jake's On My Way, and his note after the
// test. The seeded sample thread (Sam Sample) is hidden while filming. And her pool, and every
// other pool on Jake's route today, drawn out on the diagram (owner, 2026-12-17: "show a pool
// diagram that's actually filled out"): a kidney pool with a spa, its skimmer, main drain,
// return, light, steps, a waterfall, and the yard. The recording pins its findings on the main
// drain and the skimmer (DemoVideoTests).
// --undo: removes the stand-in number and brings the sample thread back. The film's thread stays
// (demo:reset doesn't touch texts); it's soft-deleted too.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const repo = join(import.meta.dirname, "..", "..", "..");
const ref = JSON.parse(readFileSync(join(repo, "config", "supabase-dev.json"), "utf8")).projectRef;
const apply = process.argv.includes("--apply");
const undo = process.argv.includes("--undo");

const SHOP = `(select c.id from company c join membership m on m.company_id = c.id and m.role = 'owner'
  join auth.users u on u.id = m.user_id where u.email = 'owner@demo.leakbook.test' and c.deleted_at is null
  order by c.created_at limit 1)`;
const LINE = "00000000-0000-4000-8000-0000000de701";
const THREAD = "00000000-0000-4000-8000-0000000de702";
const SAMPLE = "00000000-0000-4000-8000-00000000f001";
const user = (email) => `(select id from auth.users where email = '${email}')`;

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Phoenix" }).format(new Date());
const yesterday = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Phoenix" }).format(
  new Date(Date.now() - 86400000),
);
const at = (day, time) => `('${day} ${time}'::timestamp at time zone 'America/Phoenix')`;

const mark = (kind, x, y, s, extra = {}) => ({ kind, x, y, s, ...extra });
const LAYOUT = {
  centered: true,
  spa: { x: 0.86, y: 0.24, r: 13 },
  landmarks: [
    mark("skimmer", 0.5, 0.1, 14),
    mark("mainDrain", 0.36, 0.55, 12),
    mark("light", 0.55, 0.86, 12),
    mark("poolReturn", 0.2, 0.3, 12),
    mark("steps", 0.76, 0.64, 18, { turn: 3 }),
    mark("waterfall", 0.08, 0.62, 18),
    mark("tree", 0.07, 0.14, 22),
    mark("equipment", 0.93, 0.82, 18),
    mark("rock", 0.12, 0.9, 14),
  ],
};

const messages = [
  [
    "in",
    null,
    yesterday,
    "16:12",
    "Hi, our pool is losing about an inch a day and the bill went way up. Can someone come find the leak?",
  ],
  [
    "out",
    "owner@demo.leakbook.test",
    yesterday,
    "16:20",
    "Hi Cindy, this is Dana at Canyon State Leak Detections. Jake can be there tomorrow at 2 PM for a leak detection. Does that work?",
  ],
  ["in", null, yesterday, "16:24", "Perfect. The side gate code is 4412."],
  [
    "out",
    "jake@demo.leakbook.test",
    today,
    "13:41",
    "Hi Cindy, this is Jake from Canyon State Leak Detections. I’m on my way and should be there about 2:00 PM.",
  ],
  ["in", null, today, "13:43", "Great, thank you!"],
  [
    "out",
    "jake@demo.leakbook.test",
    today,
    "15:06",
    "Found it: a crack in the main drain line under the deep end. Your report and the repair quote are in your email.",
  ],
  ["in", null, today, "15:11", "Wow, that was fast. Thank you so much!"],
];

let sql;
if (undo) {
  sql = `
update phone_line set deleted_at = now() where id = '${LINE}';
update conversation set deleted_at = now() where id = '${THREAD}';
update text_message set deleted_at = now() where conversation_id = '${THREAD}';
update conversation set deleted_at = null where id = '${SAMPLE}';`;
} else {
  sql = `
do $$
declare shop uuid := ${SHOP};
declare cindy uuid;
declare cindy_phone text;
declare job uuid;
declare pool uuid;
begin
  select c.id, c.phone, j.id, j.property_id into cindy, cindy_phone, job, pool from job j
    join customer c on c.id = j.bill_to_customer_id
    where j.company_id = shop and j.deleted_at is null and j.second_tech_id = ${user("jake@demo.leakbook.test")}
      and (j.scheduled_start at time zone 'America/Phoenix')::date = '${today}'
    order by j.scheduled_start desc limit 1;
  if cindy is null then raise exception 'No stop for Jake today: run demo:reset first'; end if;

  update property set diagram_shape = 'kidney', has_pool = true, has_spa = true,
    diagram_layout = ${lit(JSON.stringify(LAYOUT))}::jsonb
    where company_id = shop and (id = pool or id in (select j.property_id from job j
      where j.company_id = shop and j.deleted_at is null
        and ${user("jake@demo.leakbook.test")} in (j.assigned_user_id, j.second_tech_id)
        and (j.scheduled_start at time zone 'America/Phoenix')::date = '${today}'));

  insert into phone_line (id, company_id, number, source, status)
    values ('${LINE}', shop, '+16025550147', 'new', 'active')
    on conflict (id) do update set deleted_at = null, status = 'active', company_id = shop;

  update conversation set deleted_at = now() where id = '${SAMPLE}';

  delete from text_message where conversation_id = '${THREAD}';
  insert into conversation (id, company_id, phone, customer_id, last_at, last_preview, unread)
    values ('${THREAD}', shop, '+1' || regexp_replace(cindy_phone, '\\D', '', 'g'), cindy,
      ${at(today, messages.at(-1)[3])}, ${lit(messages.at(-1)[4])}, false)
    on conflict (id) do update set deleted_at = null, customer_id = excluded.customer_id,
      phone = excluded.phone, last_at = excluded.last_at, last_preview = excluded.last_preview, unread = false;
${messages
  .map(
    ([
      dir,
      by,
      day,
      time,
      body,
    ]) => `  insert into text_message (company_id, conversation_id, direction, body, status, sent_by, job_id, created_at)
    values (shop, '${THREAD}', '${dir}', ${lit(body)}, '${dir === "in" ? "received" : "delivered"}', ${by ? user(by) : "null"}, ${day === today ? "job" : "null"}, ${at(day, time)});`,
  )
  .join("\n")}
end $$;`;
}

function lit(s) {
  return `'${s.replaceAll("'", "''")}'`;
}

if (!apply && !undo) {
  console.log(sql);
  process.exit(0);
}
const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: "POST",
  headers: { "content-type": "application/json", authorization: "Bearer injected-by-proxy" },
  body: JSON.stringify({ query: sql }),
});
console.log(res.status, await res.text());
if (!res.ok) process.exit(1);
