// node scripts/google-play.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  describeTracks,
  pickVersionCode,
  productionPlan,
  releaseNotes,
  releaseWith,
  versionFromName,
} from "./google-play.mjs";

const rel = (name, codes, status = "completed", extra = {}) => ({
  name,
  versionCodes: codes.map(String),
  status,
  ...extra,
});
const tracks = [
  { track: "production", releases: [rel("1.0.4", [9])] },
  { track: "internal", releases: [rel("14 (1.0.6)", [14]), rel("1.0.5", [13], "inactive")] },
];

// The newest on Internal testing, or the one asked for if it's on a track.
assert.equal(pickVersionCode(tracks, ""), 14);
assert.equal(pickVersionCode(tracks, "13"), 13);
assert.throws(() => pickVersionCode(tracks, "15"), /isn't on any Google Play track/);
assert.throws(() => pickVersionCode(tracks, "abc"), /not a version code/);
assert.throws(
  () => pickVersionCode([{ track: "production", releases: [] }], ""),
  /Nothing on Internal/,
);

// Names: EAS names releases "14 (1.0.6)"; the Console's are the version.
assert.equal(versionFromName(releaseWith(tracks, 14).name), "1.0.6");
assert.equal(versionFromName("1.0.5"), "1.0.5");
assert.equal(versionFromName(undefined), undefined);

// A full rollout replaces Production's release.
assert.deepEqual(productionPlan(tracks, { code: 14, version: "1.0.6", notes: "N" }), {
  release: {
    name: "1.0.6",
    versionCodes: ["14"],
    status: "completed",
    releaseNotes: [{ language: "en-US", text: "N" }],
  },
});
// A staged rollout.
const staged = productionPlan(tracks, { code: 14, version: "1.0.6", notes: "N", rollout: "20" });
assert.equal(staged.release.status, "inProgress");
assert.equal(staged.release.userFraction, 0.2);
assert.throws(
  () => productionPlan(tracks, { code: 14, version: "1.0.6", notes: "N", rollout: 0 }),
  /percent/,
);
// Already there, or Production is newer: nothing to do.
assert.match(
  productionPlan(tracks, { code: 9, version: "1.0.4", notes: "N" }).done,
  /already in Production/,
);
assert.match(
  productionPlan([{ track: "production", releases: [rel("1.0.7", [15])] }], {
    code: 14,
    version: "1.0.6",
    notes: "N",
  }).done,
  /newer than 14/,
);
// A draft in Production doesn't count as there.
assert.ok(
  productionPlan([{ track: "production", releases: [rel("1.0.6", [14], "draft")] }], {
    code: 14,
    version: "1.0.6",
    notes: "N",
  }).release,
);

// Release notes come from the README; every version's block fits Play's 500 characters.
const readme = readFileSync(new URL("../docs/play-store/README.md", import.meta.url), "utf8");
assert.match(
  releaseNotes(readme, "1.0.6"),
  /^Arrival windows: .*\nClearer messages when something can't sync\.$/s,
);
assert.match(releaseNotes(readme, "1.0.1"), /^Monthly Billing/);
assert.throws(() => releaseNotes(readme, "9.9.9"), /No release notes for 9\.9\.9/);
const version = JSON.parse(
  readFileSync(new URL("../apps/mobile/app.json", import.meta.url), "utf8"),
).expo.version;
assert.ok(releaseNotes(readme, version), `apps/mobile/app.json's ${version} has release notes`);
assert.throws(
  () => releaseNotes("**2.0.0** x\n\n```text\n" + "a".repeat(501) + "\n```", "2.0.0"),
  /501 characters/,
);

// The summary lists Production first.
assert.deepEqual(describeTracks([tracks[1], tracks[0]]), [
  "Production: 1.0.4 (code 9), completed",
  "Internal testing: 14 (1.0.6) (code 14), completed; 1.0.5 (code 13), inactive",
]);

console.log("google-play: ok");
