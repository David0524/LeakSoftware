# Let shops connect the Stripe account they already have (Claude in Chrome)

Paste everything below the line into Claude in Chrome. Have two tabs signed in first: Stripe
(https://dashboard.stripe.com, the Sundeck Pro account's owner) and Vercel (https://vercel.com).
It takes about ten minutes and needs no secret values. When it finishes, paste its report back
to Claude Code.

Why (owner, 2026-12-03): Set Up Payments always made a new Stripe account. A shop that already
used Stripe (Nick's) got a second account with the same name under one login and couldn't find
its payments. Settings › Payments now offers **Connect My Stripe Account**, which uses Stripe's
OAuth for Standard accounts: the owner signs in to Stripe and picks the account they have. The
button stays hidden until the client ID below is in Vercel.

---

You're turning on one Connect setting in my company's Stripe account, **Sundeck Pro**
(sundeckpro.com), adding one webhook event, and adding one Vercel variable. Shops connect their
own Stripe accounts to us so their customers can pay them; work carefully.

## Rules

1. Never reveal, copy, type, roll, or delete a **secret key** (`sk_live_…`, `rk_live_…`) or a
   **signing secret** (`whsec_…`), and never put one in your report. Don't open "Reveal" on
   anything. The OAuth **client ID** (`ca_…`) is not a secret: it appears in every sign-in link.
2. Change only what the steps say. Don't create, delete or disable webhooks, change their URL or
   API version, or touch the sandbox, test mode, any connected account, products, prices or
   payouts.
3. Copy settings **word for word** before and after each change.
4. If something isn't where these steps say (Stripe and Vercel move things), look nearby, then
   tell me where you found it, or that you couldn't. If Stripe asks you to accept terms or warns
   about anything else, stop and ask me.

## Step 1: Turn on OAuth (live mode)

1. In Stripe, make sure you're in **live mode** (the account picker says Sundeck Pro, not
   "Sundeck Pro sandbox", and there's no "Test mode" banner).
2. Open https://dashboard.stripe.com/settings/connect/onboarding-options/oauth (Settings ›
   Connect › Onboarding options › OAuth).
3. Turn on **OAuth for Standard accounts** (it may read "Onboard accounts with OAuth").
4. Under **Redirects** (redirect URIs), add exactly `https://sundeckpro.com/api/stripe/connect`
   and save. Leave any others there as they are; if there are others, list them in the report.
5. Copy the **live mode client ID** (`ca_…`) shown on that page.

## Step 2: One event on the Connected accounts webhook

1. Open **Developers › Webhooks** (or **Workbench › Webhooks** / **Event destinations**).
2. Find the destination whose URL is `https://sundeckpro.com/api/stripe/webhook` and that listens
   to events from **Connected accounts**, probably named **Sundeck Pro Customers**
   (`we_1UcZ9pQS7f6dOQmZtCobHFmA`). Copy its event list.
3. Edit it, add `account.application.deauthorized` (when a shop disconnects us in Stripe), keep
   every other event, and save. Copy the event list again.

## Step 3: The client ID in Vercel

1. In Vercel, open the project that serves `sundeckpro.com` › **Settings › Environment
   Variables**.
2. Add `STRIPE_CONNECT_CLIENT_ID` = the `ca_…` from Step 1, for **Production only** (Preview and
   Development have no Stripe keys). If it already exists, tell me its environments and replace
   its Production value.
3. Open **Deployments**, find the newest **Production** deployment, and choose **Redeploy**
   (keep "Use existing build cache" off). Wait for it to be Ready.

## Report

Send back:
- Whether OAuth for Standard accounts is on, the redirect URIs before and after, and the live
  client ID.
- The Connected accounts webhook's ID and its event list before and after.
- The Vercel variable's environments, and the redeployed deployment's URL and status.
- Anything you skipped or couldn't find, and why.
