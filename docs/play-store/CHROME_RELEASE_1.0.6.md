# Release Android 1.0.6 on Google Play (Claude in Chrome)

Nothing to download: the Android workflow already built 1.0.6 (version code 14) and uploaded it to
the **Internal testing** track itself. This handoff only moves it to Production. Paste everything
below the line into Claude in Chrome, signed in with the Google account that owns the Play
developer account (office@sundeckpro.com).

---

You're helping me release an update of my company's Android app, **Sundeck Pro** (package
`com.sundeckpro.app`), on Google Play. Work in the Google Play Console
(https://play.google.com/console). This update is **version 1.0.6, version code 14**. It is
already uploaded to Internal testing; your job is to put it in Production. It includes everything
in 1.0.4 and 1.0.5, so it replaces whichever of those is in Production or in review. I'm here to
confirm.

## Rules

1. **Never type, read out, or store a password or key.** If a page asks for one, stop and ask me.
2. **Stop and ask me before you press Start rollout, Send for review, or Publish**, before
   accepting any agreement or declaration, and before changing anything not in these steps.
   Tell me what the screen says first.
3. If Play shows an error, a warning, or something these steps don't cover, copy it **word for
   word** and ask me. Don't guess.
4. Don't change the store listing, app content, countries, or pricing.

## Step 0: where things stand

1. Sundeck Pro › **Publishing overview**, and **Test and release › Production**. Write down
   which version is live in Production (name and code), and whether anything is in review or
   waiting to publish.
2. **Test and release › Testing › Internal testing.** Check the latest release is version code
   **14**, version name **1.0.6**. If it isn't there, stop and tell me.
3. If an older Production release (1.0.4 or 1.0.5) is **in review**, tell me; 1.0.6 replaces it,
   so we'll go on unless I say stop.

## Step 1: production

1. **Test and release › Production › Create new release** (or, on the Internal testing page,
   **Promote release › Production**).
2. If it's an empty release: **Add from library** › pick version code **14** (1.0.6) › Add to
   release. Remove any other bundle it pre-fills.
3. **Release name:** `1.0.6`
4. **Release notes** (en-US), exactly:

   ```text
   <en-US>
   Arrival windows: tell a customer 9:00–11:00 AM instead of an exact time; planning keeps the stop inside it.
   Forms look like iPhone: labels on the left, values on the right.
   Today, redesigned: a blue header and a card for each stop.
   Lock a stop's time, then move it anywhere on the route: its time stays.
   Videos: pick from your library; customers play them in the report.
   Clearer messages when something can't sync.
   </en-US>
   ```

5. **Next** › copy every error and warning on the review page word for word. Errors block the
   release; warnings don't.
6. Ask me before **Save** / **Send changes for review** / **Start rollout to Production**, and
   tell me exactly what the button says. If it offers a rollout percentage, ask me (I expect
   100%).
7. After I say go, press it, then open **Publishing overview** and copy what it shows (in
   review, or changes ready to publish). If changes are ready to publish but not sent, ask me
   before **Send changes for review**.

## Report back

```text
BEFORE: Production was <name> (code <n>), <live | in review | ...>
INTERNAL TESTING: code <n>, name <...>
PRODUCTION: release <name>, code <n>, status <in review | ...>
ERRORS: ... (word for word)
WARNINGS: ... (word for word)
PUBLISHING OVERVIEW: ...
```
