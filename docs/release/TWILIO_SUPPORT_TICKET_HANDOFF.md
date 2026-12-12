# Twilio: support ticket for Southern Nevada's stuck A2P review (Claude in Chrome)

Paste everything below the line into Claude in Chrome. Sign in first to
https://console.twilio.com as the owner of Sundeck Pro's Twilio account. It takes about 10
minutes. Chrome fills in the ticket and stops; **you read it and press Submit yourself.** When it
finishes, paste its report (with the ticket number) back to Claude Code.

Why: Southern Nevada Leak Detection's A2P messaging profile (Trust Product
`BUe2ce7ceba96689553d113bd79a67757f`) has been "In review" since 2026-12-02 with no errors. Twilio
usually takes a few days. Checked with `scripts/twilio-status.sh` on 2026-12-12. The brand,
campaign, and number hosting can't start until it's approved.

How it went on 2026-12-12 (ticket #30685414), for next time:

- help.twilio.com has no ticket link. It opens on an AI chat; sending one line ("I need to open a
  support ticket about …") makes it offer **Submit a ticket** (free on the Developer plan; live
  chat and phone need a paid plan).
- The ticket form has no product, category, Account SID, or email fields, and **it dropped the
  subject and description we typed**: the ticket went in with Twilio's placeholder text. The
  details went in as the ticket's first comment instead, which kept them. Next time, submit, then
  add the details as a comment and reload to confirm it shows.

---

You're helping me open a support ticket in my company's Twilio account, **Sundeck Pro**. You fill
in the form; I read it and submit it myself.

## Rules

1. **Don't press Submit, Send, or Create** on the ticket. Fill it in, then stop and tell me it's
   ready.
2. **Don't change anything else** in the account: no profiles, registrations, numbers, settings,
   or billing. Don't press Edit, Resubmit, Delete, or Cancel anywhere.
3. **Never type, copy, or read out** an auth token, an API key or secret, a password, a
   verification code, or an EIN or tax ID. If the form asks for one, stop and ask me.
4. Don't buy or upgrade a support plan. If the form needs a paid plan, stop and tell me what it
   says.
5. If you see an error, a warning, or something these steps don't cover, copy it **word for
   word** and ask me.

## Step 1: Open a new ticket

1. Make sure the Console is on the main account, **My First Twilio Account** (Account SID starts
   with **ACe3da14**). If it shows a subaccount, switch back with the account switcher.
2. Open https://help.twilio.com and choose **Submit a ticket** (or **Contact support**). If it
   offers a list of topics, pick the closest to **Messaging › A2P 10DLC / Trust Hub
   registration**. If it shows suggested articles first, skip past them to the form.
3. Write down the exact choices you made (product, category, priority) and what each list
   offered.

## Step 2: Fill in the form

- **Account SID:** the subaccount **Southern Nevada Leak Detection / All In Pool Solutions**
  (its SID starts with **AC2cd978**). Copy the full SID from the Console's account switcher or
  Account Info page; it isn't written here because this file is public. If there's a second field
  for the main account, copy **My First Twilio Account**'s SID (starts with **ACe3da14**) the
  same way.
- **Priority / severity:** the normal or medium level. Not urgent.
- **Subject:** `A2P messaging profile in review for 10 days (BUe2ce7ceba96689553d113bd79a67757f)`
- **Description:** copy this exactly, putting the subaccount's full SID where it says to:

  > Hello,
  >
  > We're an ISV (Sundeck Pro, LLC; our primary business profile is approved). For our customer
  > Southern Nevada Leak Detection LLC, in subaccount [paste the AC2cd978… SID here], the A2P
  > messaging profile (Trust Product) BUe2ce7ceba96689553d113bd79a67757f has been "In review"
  > since December 2, 2026, with no errors shown.
  >
  > The customer's secondary business profile, BU8135c9b044087c966905829594bbcf3f, was approved
  > the same day. Two earlier secondary profiles in that subaccount (BU2249404f61a4a4a635db3d01be746791
  > and BU1973fb007338e09d37fa46ddd78b3e8a) were rejected with error 18602 and are not in use.
  >
  > Could you check whether the review is stuck, or whether anything is needed from us? Once it's
  > approved we'll register the Low-Volume Standard brand and a campaign.
  >
  > Thank you.

- **Email for replies:** leave whatever the form fills in for the signed-in owner. Don't type a
  different one.
- **Attachments:** none.

## Step 3: Stop and report

Don't submit. Tell me:

- **Form ready:** the product, category, priority, subject, and SIDs exactly as they appear in
  the form.
- **Anything the form asked that these steps don't cover**, word for word.

When I say "submitted", write down the **ticket number** and any message Twilio shows after
submitting (for example an expected reply time), word for word.
