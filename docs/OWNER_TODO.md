# Things only the owner can do

Owner, 2026-10-22: "a list of things you need from me. I'll knock them out later." Newest
first. Tick an item off by deleting it (and tell Claude, so it can check the result).

## From 2026-11-27: connect Twilio (texting has never been live)

Texting was built in October but Twilio was never connected: no keys on Vercel, no Business
Profile, no numbers. Until these are done every "sent" text is demo mode, and the Health page
shows Texting "Not set up". Shops can already send their business details; they wait until then.

1. **Done (owner, 2026-11-29): Twilio approved the Business Profile.** Was: **Twilio Business Profile (ISV)** for Sundeck Pro, LLC (Trust Hub › Profiles › Business
   Profile, "ISV"): EIN, the LLC's street address, a representative (name, title, email, phone),
   a social media URL, notifications to office@sundeckpro.com. Use the legal name exactly as on
   the EIN letter (CP 575). Claude in Chrome can fill it in; Twilio approves in a few days.
2. **Vercel › web project › Environment Variables (Production)**, then Redeploy:
   `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` (Twilio Console › Account Info), and
   `TWILIO_PRIMARY_PROFILE_SID` (the approved profile's BU… id). Leave
   `TWILIO_MESSAGING_SERVICE_SID` empty: each shop gets its own.
3. **Twilio › Messaging › Settings › Geo permissions:** United States and Canada only.
4. **Use My Own Number shops** (first: Southern Nevada Leak Detection, (702) 381-1966): once Admin
   › Texting shows "Waiting for the number to be hosted", start a Hosted SMS order for the number
   in that shop's subaccount (Twilio Console › switch to the subaccount › Phone Numbers › Port &
   Host › Host numbers). The shop owner signs the authorization email and answers Twilio's
   verification call. The app notices the number and finishes by itself. (Twilio's hosting API
   is preview-only, so this one step is by hand.)

## From 2026-11-24: refunds

1. **Claude in Chrome: `docs/release/STRIPE_LIVE_CLEANUP_HANDOFF.md`** covers this and Stripe
   live mode's items 1 to 3 below. **Add `charge.refunded` to the live "Sundeck Pro Customers" webhook** (Developers ›
   Webhooks › Sundeck Pro Customers, the Connected accounts one › Add events). Refunds made with
   the new Refund button show on the invoice without it; this is for refunds a shop makes in its
   own Stripe dashboard. Claude can't reach Stripe's settings from here.

## From 2026-11-16: Stripe live mode

**Done (2026-11-16):** sundeckpro.com runs on Stripe live mode (live keys and both live webhooks;
report in `docs/DECISIONS.md`). Left for you, in Stripe live mode:

1. **Add a payout bank account** (Settings › Payouts). Without one, Sundeck Pro's subscription
   money stays in Stripe.
2. **Check the legal business name.** Stripe shows "SUNDECK PRO COLE IZHAKY MBR % COLE IZHAKY
   MBR", which looks like the IRS name plus its "care of" line. It must match the EIN letter
   (CP 575) exactly; if the letter says "Sundeck Pro LLC", fix it under Settings › Business ›
   Account details. Customers never see it (their statements say SUNDECK PRO).
3. **Read and accept the two Connect acknowledgements** (Connect › Settings: negative balance
   liability, ongoing seller compliance). Stripe marks them optional; they're legal terms, so
   they're yours to read.
4. **Wait out Stripe's account review** (2 to 3 days from 2026-11-16).
5. **First live events:** the signing secrets are confirmed when Stripe shows a 200 under each
   webhook's Event deliveries. The first will come when a shop taps Set Up Payments (Sundeck
   Pro Customers, `account.updated`) and when a shop subscribes (Sundeck Pro). Cole's Pool
   Cleaning can do both; tell Claude and it will check them.

## From 2026-11-16: autopay

1. **Done (2026-11-16, Claude in Chrome):** the sandbox's Connected accounts webhook ("Sundeck
   Pro Customers") now sends `payment_intent.succeeded` and `payment_intent.payment_failed`, so
   bank autopay settles. The site runs on the sandbox until live mode; live mode's webhooks are
   set up at launch with the list in `docs/release/LAUNCH.md` (Stripe keys row).
2. Nothing to do for Pay Over Time: each shop turns on Affirm or Klarna in its own Stripe
   dashboard, and Settings › Payments says how.

## From 2026-11-06: Google Search Console

1. **Done before 2026-11-06** (the owner set up Search Console on their own). The sitemap only
   exists since 2026-11-06 (`https://sundeckpro.com/sitemap.xml`; it was a 404 before): Search
   Console › Sitemaps › enter `sitemap.xml` › Submit, if it isn't listed there yet.
2. **Bing Webmaster Tools** (optional, also covers DuckDuckGo):
   https://www.bing.com/webmasters › Import from Google Search Console.
3. **Google Business Profile** (optional, if you want Sundeck Pro on Google Maps and in local
   results): https://business.google.com with the phone (702) 785-1548, as a service-area
   business so no street address is shown.

## From 2026-11-05: after Apple approved 1.0.0

1. **Done (2026-11-05):** 1.0.0 released and 1.0.1 (build 1076) submitted for App Review, set
   to release automatically once Apple approves it.

2. **Move the Apple developer account to Sundeck Pro, LLC.** Until then the App Store shows your
   own name as the seller. Apps, ratings and testers carry over. **Requested from Apple
   (2026-11-05; D-U-N-S number in hand).** Waiting on Apple (the owner answered their question
   on 2026-11-17 and followed up on 2026-11-23; calling them back through the contact page is
   faster than email). When Apple approves, run `docs/release/APPLE_ORG_HANDOFF.md` in Claude in
   Chrome and paste its report to Claude.
   1. The LLC's D-U-N-S number (the same one Google Play needs below). Apple's free lookup finds
      it or requests one: https://developer.apple.com/enroll/duns-lookup/. The legal name and
      address must match the LLC's Nevada registration exactly. A new number takes up to about
      a week through Apple's tool.
   2. Apple needs: the D-U-N-S number, a public website on the company's domain
      (`sundeckpro.com`), a work email on that domain, and you as someone who can sign for the
      LLC.
   3. https://developer.apple.com/contact/topic/select › **Membership and Account** › ask to
      convert the individual membership to an organization. Apple replies with a form and may
      call to confirm you can sign for the LLC.
   4. When Apple confirms, check App Store Connect › Business: the LLC's bank and tax details
      (the app is free, so nothing is paid, but Apple may ask). Tell Claude "Apple account is
      on the LLC"; Claude updates the App Store copyright and docs if anything changed.

3. **Android 1.0.0 is live on Google Play** (version code 4, United States only; approved
   and published 2026-11-15, checked in the Play Console 2026-11-16). No policy issues; review
   emails are on, to office@sundeckpro.com. Left:
   - **1.0.1 (code 6, monthly billing) is in Google's review** for production (uploaded and
     sent 2026-11-16, full rollout; also on internal testing). Watch office@sundeckpro.com.
   - Play Console's info banner: "You have not yet managed your catalog access preferences"
     (included in catalog access exports by default). Choose when convenient.
   - **Android push and automatic Play uploads, one Claude in Chrome file:**
     `docs/play-store/CHROME_PUSH_AND_UPLOAD.md` (Firebase's FCM V1 key to Expo, so Android push
     works; the Play service account, so builds upload by themselves). Play has no API access
     page any more; the invite under Users and permissions is what grants it.
   - More countries, if wanted: Production › Countries / regions (only the United States now).
   - Play's code obfuscation warning (1%, fix by February 2027) clears with 1.0.1, which is
     built with R8. Play's edge-to-edge warning (APIs deprecated in Android 15, from React
     Native's status bar and Material's bottom sheets) is a separate change for Claude; it
     doesn't block publishing.

## From 2026-10-22: Android on Google Play

1. **Set up Google Play, Expo and Firebase for the Android app**, in the order in
   `docs/play-store/README.md`: D-U-N-S number (the one Apple needs too), the Play developer
   account (organization), an Expo token, a Firebase project, the GitHub secrets, the first
   build uploaded by hand, then a Play service account so later builds upload by themselves.
   Each step says what to send back to Claude.

## From 2026-10-22: Admin portal, password reset, usage

1. **Put David's and Cole's emails on the staff list** (needed for the Admin portal). Vercel ›
   the web project › Settings › Environment Variables › `SUNDECK_STAFF_EMAILS` =
   `david@sundeckpro.com,cole@sundeckpro.com`, for Production. Redeploy. Their accounts exist
   (made 2026-10-22 with the password the owner chose; change it after the first sign-in with
   Forgot Password?). Then each one: **Admin Sign In** at the bottom of the home page, the
   portal says to set up two-step sign-in, scan the code with an authenticator app, done.

2. **Send Supabase's own emails through Resend** (sign-in links and sign-up confirmations).
   Today they go out through Supabase's built-in mailer, limited to a couple an hour. Password
   reset emails don't need this: our server already sends those through Resend.
   Supabase dashboard › the project › Authentication › Emails › SMTP Settings › Enable custom
   SMTP:
   - Host `smtp.resend.com`, port `465`, username `resend`
   - Password: a Resend API key (Resend › API Keys › Create, "Sending access" for
     `send.sundeckpro.com`)
   - Sender email `account@send.sundeckpro.com`, sender name `Sundeck Pro`
   Or create the Resend key and give it to Claude, and Claude sets it through Supabase's API.

3. **Check two keys are set on Vercel (Production)**: `RESEND_API_KEY` and
   `SUPABASE_SERVICE_ROLE_KEY`. Password reset emails, Send Password Reset, the Admin portal and
   usage tracking all need them. (Report emails already work, so the first is almost certainly
   there.)

4. **Update the app privacy answers for usage tracking** before the next App Store or Play
   review.
   - App Store Connect › the app › App Privacy: add **Product Interaction** and **Other
     Diagnostic Data**, both *linked to the user*, used for *Analytics* and *App
     Functionality*, *not* used for tracking.
   - Google Play Console › App content › Data safety: add **App activity › App interactions**
     and **App info and performance › Diagnostics**, collected, not shared, for *Analytics*.

5. **Read the privacy policy's two new lines** (sundeckpro.com/privacy, "What we keep" and "Who
   owns it"): that each person's use of the app is kept for 180 days, and that staff look at a
   shop's records to help the shop and its people, logged. The policy is still marked as a
   draft for your final legal text.

6. **Decide on the Next.js security upgrade.** The website's build warns that this Next.js
   version has a known security vulnerability and recommends upgrading. Say the word and Claude
   runs the upgrade on its own branch, checks everything, and ships it.
