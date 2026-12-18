// Shows where the Android app stands on Google Play, and promotes a release that's already on
// Google Play (normally Internal testing, where the Android workflow uploads it) to Production
// (owner, 2026-12-18: "Add the Promote to Production option"). Run by the Android workflow
// (.github/workflows/android.yml, action status or promote). The steps are the ones an owner
// clicks in the Play Console: Production › Create new release › Add from library › release name
// and notes › Start rollout. Nothing is built or uploaded.
//
// The release notes are the version's block in docs/play-store/README.md section 10
// ("**1.0.6** ... ```text ... ```"), the version being apps/mobile/app.json's expo.version unless
// the release on Google Play says otherwise. Listing, content and countries are not touched.
//
// Env: GOOGLE_PLAY_KEY_PATH (the service account's JSON key), ACTION (status | promote),
//      VERSION_CODE (optional; blank: the newest on Internal testing), ROLLOUT (percent, 1-100;
//      default 100), GITHUB_STEP_SUMMARY (optional).
// Usage: node scripts/google-play.mjs

import { appendFileSync, readFileSync } from "node:fs";
import { createSign } from "node:crypto";

export const PACKAGE = "com.sundeckpro.app";
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}`;
const NOTES_LIMIT = 500;

/** The release notes for `version` in the Play README: the ```text block after "**<version>**". */
export function releaseNotes(readme, version) {
  const esc = version.replace(/\./g, "\\.");
  const m = readme.match(
    new RegExp(`^\\*\\*${esc}\\*\\*[^\\n]*\\n+\`\`\`text\\n([\\s\\S]*?)\\n\`\`\``, "m"),
  );
  if (!m)
    throw new Error(`No release notes for ${version} in docs/play-store/README.md section 10`);
  const text = m[1].trim();
  if (text.length > NOTES_LIMIT) {
    throw new Error(
      `${version}'s release notes are ${text.length} characters; Play allows ${NOTES_LIMIT}`,
    );
  }
  return text;
}

/** Version codes in a track's releases, newest first. */
const codesOf = (track) =>
  (track?.releases ?? []).flatMap((r) => (r.versionCodes ?? []).map(Number)).sort((a, b) => b - a);

const trackNamed = (tracks, name) => tracks.find((t) => t.track === name);

/** The version code to promote: the one asked for, or the newest on Internal testing. */
export function pickVersionCode(tracks, asked) {
  if (asked) {
    const code = Number(asked);
    if (!Number.isInteger(code) || code <= 0) throw new Error(`"${asked}" is not a version code`);
    if (!tracks.some((t) => codesOf(t).includes(code))) {
      throw new Error(
        `Version code ${code} isn't on any Google Play track. Upload it first (Android workflow, action build).`,
      );
    }
    return code;
  }
  const internal = codesOf(trackNamed(tracks, "internal"));
  if (!internal.length)
    throw new Error(
      "Nothing on Internal testing. Upload a build first (Android workflow, action build).",
    );
  return internal[0];
}

/** The release on Google Play that holds `code`, if any (for its name). */
export function releaseWith(tracks, code) {
  for (const t of tracks) {
    for (const r of t.releases ?? [])
      if ((r.versionCodes ?? []).map(Number).includes(code)) return r;
  }
  return undefined;
}

/** The version name in a release name like "1.0.6" or "14 (1.0.6)". */
export function versionFromName(name) {
  return name?.match(/\b(\d+\.\d+\.\d+)\b/)?.[1];
}

/**
 * What to do with Production. `done` when `code` is already Production's release (or older than
 * it: Google Play won't take a lower code), else the release to put there.
 */
export function productionPlan(tracks, { code, version, notes, rollout = 100 }) {
  const production = trackNamed(tracks, "production");
  const current = (production?.releases ?? []).filter((r) => r.status !== "draft");
  const live = codesOf({ releases: current });
  if (live.includes(code)) {
    const r = releaseWith([{ releases: current }], code);
    return { done: `Version code ${code} is already in Production (${r?.status ?? "unknown"}).` };
  }
  if (live.length && live[0] > code) {
    return { done: `Production already has version code ${live[0]}, newer than ${code}.` };
  }
  const pct = Number(rollout);
  if (!(pct > 0 && pct <= 100))
    throw new Error(`Rollout "${rollout}" must be a percent from 1 to 100`);
  const release = {
    name: version,
    versionCodes: [String(code)],
    status: pct === 100 ? "completed" : "inProgress",
    releaseNotes: [{ language: "en-US", text: notes }],
  };
  if (pct < 100) release.userFraction = pct / 100;
  return { release };
}

/** One line per track, for the summary. */
export function describeTracks(tracks) {
  const order = ["production", "beta", "alpha", "internal"];
  const label = {
    production: "Production",
    beta: "Open testing",
    alpha: "Closed testing",
    internal: "Internal testing",
  };
  const rank = (t) => (order.includes(t.track) ? order.indexOf(t.track) : order.length);
  return [...tracks]
    .sort((a, b) => rank(a) - rank(b))
    .map((t) => {
      const rs = (t.releases ?? []).map((r) => {
        const pct = r.userFraction ? ` at ${Math.round(r.userFraction * 100)}%` : "";
        return `${r.name ?? "(no name)"} (code ${(r.versionCodes ?? []).join(", ") || "none"}), ${r.status}${pct}`;
      });
      return `${label[t.track] ?? t.track}: ${rs.join("; ") || "nothing"}`;
    });
}

/** An OAuth access token for the service account (a signed JWT, no libraries). */
async function accessToken(key) {
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = b64({ alg: "RS256", typ: "JWT" });
  const body = b64({
    iss: key.client_email,
    scope: "https://www.googleapis.com/auth/androidpublisher",
    aud: key.token_uri ?? "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  });
  const sig = createSign("RSA-SHA256").update(`${head}.${body}`).sign(key.private_key, "base64url");
  const res = await fetch(key.token_uri ?? "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${head}.${body}.${sig}`,
    }),
  });
  const json = await res.json();
  if (!res.ok)
    throw new Error(`Google sign-in failed: ${json.error_description ?? json.error ?? res.status}`);
  return json.access_token;
}

function makeClient(token) {
  return async (method, path, body) => {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const json = text ? JSON.parse(text) : {};
    if (!res.ok) {
      const err = new Error(`${method} ${path}: ${json.error?.message ?? res.status}`);
      err.status = res.status;
      throw err;
    }
    return json;
  };
}

async function main() {
  const action = process.env.ACTION ?? "status";
  if (!["status", "promote"].includes(action)) throw new Error(`Unknown ACTION "${action}"`);
  const lines = [];
  const say = (line) => {
    console.log(line);
    lines.push(line);
  };

  const key = JSON.parse(readFileSync(process.env.GOOGLE_PLAY_KEY_PATH, "utf8"));
  const api = makeClient(await accessToken(key));
  const edit = await api("POST", "/edits");
  let committed = false;
  try {
    const { tracks = [] } = await api("GET", `/edits/${edit.id}/tracks`);
    say("**Google Play now**");
    for (const l of describeTracks(tracks)) say(`- ${l}`);
    if (action === "status") return;

    const code = pickVersionCode(tracks, process.env.VERSION_CODE?.trim());
    const appVersion = JSON.parse(readFileSync("apps/mobile/app.json", "utf8")).expo.version;
    const version = versionFromName(releaseWith(tracks, code)?.name) ?? appVersion;
    const notes = releaseNotes(readFileSync("docs/play-store/README.md", "utf8"), version);
    const plan = productionPlan(tracks, {
      code,
      version,
      notes,
      rollout: process.env.ROLLOUT || 100,
    });
    say("");
    if (plan.done) {
      say(plan.done);
      return;
    }
    await api("PUT", `/edits/${edit.id}/tracks/production`, {
      track: "production",
      releases: [plan.release],
    });
    try {
      await api("POST", `/edits/${edit.id}:commit`);
      committed = true;
      say(
        `Promoted ${version} (code ${code}) to Production${plan.release.userFraction ? ` for ${plan.release.userFraction * 100}% of users` : ""}. Google reviews it before it goes out (usually hours, up to a few days); Publishing overview shows where it is.`,
      );
    } catch (e) {
      // With managed publishing, or a Console setting that holds changes, Play refuses to send
      // them for review from the API; commit them unsent and say what's left.
      if (!/changesNotSentForReview/.test(e.message)) throw e;
      await api("POST", `/edits/${edit.id}:commit?changesNotSentForReview=true`);
      committed = true;
      say(
        `Put ${version} (code ${code}) in Production, not yet sent for review: Play Console › Publishing overview › Send changes for review.`,
      );
    }
  } finally {
    if (!committed) await api("DELETE", `/edits/${edit.id}`).catch(() => {});
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    const hint =
      e.status === 403
        ? " The service account may lack permission to release to Production: Play Console › Users and permissions › the service account › App permissions › Sundeck Pro › Release to production."
        : "";
    console.error(`::error::${e.message}${hint}`);
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n**Failed:** ${e.message}${hint}\n`);
    process.exit(1);
  });
}
