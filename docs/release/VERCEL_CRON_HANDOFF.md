# Vercel scheduled jobs aren't running (Claude in Chrome)

Paste everything below the line into Claude in Chrome while you're signed in to Vercel
(https://vercel.com) as the account that owns the website. When it finishes, paste its report
back to Claude Code.

Why (2026-12-01): the database logs show that none of the website's scheduled jobs reach the
database. That includes the daily job (billing, visit reports, share links), the weekly
summary email, chemistry alerts, and the 30-minute texting check. Southern Nevada's rejected
Twilio business profile went unnoticed because of it, and their corrected resubmission
(legal name SNLD LLC) is waiting for the texting check to run. The website answers each job's
address with "Not allowed" (401) when the job's password, `CRON_SECRET`, doesn't match. The two
likely causes are that `CRON_SECRET` is missing on Production or that cron jobs are switched off.
The repository's top `vercel.json` now lists all four jobs (commit 8194e01).

---

You're checking the scheduled jobs (Vercel calls them **Cron Jobs**) for my company's website,
**Sundeck Pro** (sundeckpro.com), on Vercel (https://vercel.com). They should run on their
own, and they don't. I need to know why, and to get them running.

## Rules

1. Only look at, and change, what's listed below. Don't delete, pause, or transfer a project.
   Don't remove a domain or an environment variable, and don't change the plan or payment
   details.
2. Never reveal, read out, copy, or store the value of a secret, token, password, or key. You
   may say whether a variable **exists** and which environments it applies to, but never its
   value. If a step would show a value, don't open it. If a page asks you for a password or
   code, stop and tell me.
3. Before each change, copy the current setting **word for word**. After it, copy the new one.
4. If something isn't where these steps say (Vercel moves things), look nearby, then tell me
   where you found it, or that you couldn't.
5. If a change asks you to confirm a cost, stop and ask me.

## Step 1: Find the project

1. Open the team **drudd524-4205's projects** (the team picker is at the top left).
2. Open the project that serves **sundeckpro.com**. Write down its name.
3. **Settings › Build and Deployment** (it may be called "General"): copy the **Root
   Directory** value word for word (empty means the repository's top folder). Don't change it.

## Step 2: Cron Jobs

1. Open the project's **Settings › Cron Jobs** (it may also be a **Cron Jobs** tab under
   Observability or Logs).
2. Is cron **Enabled** or **Disabled**? If it's disabled, turn it **on**, and record the old and
   new states.
3. List every job shown, with its path and schedule, word for word. Expected:
   - `/api/cron/daily`: `45 15 * * *`
   - `/api/cron/weekly`: `5 * * * *`
   - `/api/cron/chemistry`: `35 * * * *`
   - `/api/cron/texting`: `20,50 * * * *`
4. For each job, open its logs or recent runs if Vercel shows them. Copy the last few runs:
   time, and the response status (for example 200, 401, 500, or 503). Copy any error text.

## Step 3: The job password

1. **Settings › Environment Variables**. Search for `CRON_SECRET`.
2. Report only whether it **exists**, and which environments it's set for (Production,
   Preview, Development). **Don't reveal its value.**
3. If it doesn't exist, or isn't set for Production, **stop here and tell me**. Don't create
   it; I'll add it myself.
4. Also report, without values, whether these exist for Production: `TWILIO_ACCOUNT_SID`,
   `TWILIO_AUTH_TOKEN`, `TWILIO_PRIMARY_PROFILE_SID`, `SUPABASE_SERVICE_ROLE_KEY`.

## Step 4: Run the texting job once

Only if Step 3 found `CRON_SECRET` on Production and Step 2 shows cron enabled:

1. Back on **Cron Jobs**, click **Run** next to `/api/cron/texting`.
2. Wait about 30 seconds, then open that job's logs (or the project's **Logs**, filtered to
   the path `/api/cron/texting`). Copy the response status and any text shown for that run.

## Report

Send back:
- The project name and its Root Directory (Step 1).
- Whether cron was enabled, and anything you changed (old value, new value).
- The list of jobs and schedules, and the recent runs with their statuses.
- Whether `CRON_SECRET` and the other variables exist, and for which environments (no values).
- The result of the Step 4 run, word for word.
- Anything you couldn't find or didn't do, and why.

## If `CRON_SECRET` is missing (for the owner, not Claude in Chrome)

1. Make a long random value. In a Mac Terminal, `openssl rand -hex 32` makes one, or use a
   password manager's generator (40+ characters, letters and digits).
2. On the project: **Settings › Environment Variables › Add**. Name `CRON_SECRET`, paste the
   value, environment **Production** only, then Save. You don't need to keep the value
   anywhere else: Vercel sends it to the website by itself.
3. **Deployments** › the newest Production one › **⋯ › Redeploy**.
4. **Cron Jobs** › **Run** next to `/api/cron/texting`, then tell Claude Code it's done.
