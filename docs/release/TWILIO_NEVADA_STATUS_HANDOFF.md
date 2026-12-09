# Twilio: Southern Nevada's texting registration status (Claude in Chrome)

Paste everything below the line into Claude in Chrome. Sign in first to
https://console.twilio.com as the owner of Sundeck Pro's Twilio account. It takes about 10
minutes and changes nothing. When it finishes, paste its report back to Claude Code.

Why this is in Chrome: Claude Code can see the shop's registration only as the app recorded it
(step "Waiting for messaging profile review", last checked 2026-12-08, no errors). Reading
Twilio's own review status for a shop's subaccount needs that subaccount's auth token, and
Claude Code's safety rules block a session from pulling it out. The Console shows the same
status without any key changing hands.

What it covers (`docs/OWNER_TODO.md`, Twilio):

1. The review status of each registration in Southern Nevada Leak Detection's subaccount:
   business profile, A2P messaging profile, brand, campaign.
2. Whether a hosted-number order exists for (702) 381-1966.
3. The main account's Geo permissions for texting (should be United States and Canada only).

---

You're helping me check the status of a texting registration in my company's Twilio account,
**Sundeck Pro**. This is **read-only**: you look and report, you change nothing.

## Rules

1. **Change nothing.** Don't press Submit, Save, Edit, Create, Register, Delete, Cancel, Resubmit,
   or any button that starts a purchase, order, or review. Opening pages, tabs, and detail views is
   fine.
2. **Never reveal, copy, or read out** an auth token, an API key or secret, a password, a
   verification code, or a full EIN or tax ID. If a page hides one behind "Show", leave it hidden.
3. Don't start a **Hosted SMS** (Host numbers) order, even if the Console suggests it. Tell me what
   it says instead.
4. If you see an error, a rejection, a warning, or something these steps don't cover, copy it
   **word for word**. Don't guess what it means.
5. If you're not sure which account or subaccount you're in, stop and ask.

## Step 1: Switch to the shop's subaccount

1. Open https://console.twilio.com.
2. Use the account switcher (the account name at the top left) and pick the subaccount named
   **Southern Nevada Leak Detection / All In Pool Solutions**. Its Account SID starts with
   **AC2cd978**.
3. Confirm the account name at the top now shows that subaccount before going on.

## Step 2: Trust Hub profiles

1. Open **Trust Hub › Customer Profiles** (in the left menu, or search "Customer Profiles").
2. For every profile listed, write down: **name**, **SID** (starts with BU), **status** (for
   example Draft, Pending review, In review, Twilio approved, Twilio rejected), and the last
   updated date. I expect one with SID **BU8135c9b0…** to be approved.
3. Open **Trust Hub › Trust Products** (or "A2P Messaging Profile"). Write down the same for each.
   I expect one with SID **BUe2ce7ceb…**, the A2P messaging profile, probably in review.
4. For any profile that's rejected or shows evaluation errors, open it and copy every error or
   failure reason word for word.

## Step 3: A2P 10DLC brand and campaign

1. Open **Messaging › Regulatory Compliance** (sometimes **Messaging › Senders › A2P 10DLC**).
2. Write down what it shows for **Brands**: brand name, status, brand type, and any failure reason.
   I expect none yet (the app registers the brand after the messaging profile is approved). Say so
   if there are none.
3. Write down what it shows for **Campaigns**: campaign name, status, any failure reason. I expect
   none yet.
4. Copy any banner on these pages word for word.

## Step 4: Phone numbers in the subaccount

1. Open **Phone Numbers › Manage › Active numbers**. Write down every number listed (I expect none).
2. Open **Phone Numbers › Port & Host** (Host numbers or Hosted SMS). Write down any order for
   **(702) 381-1966** and its status. I expect none yet. Don't start one.

## Step 5: Geo permissions on the main account

1. Switch back to the main account (**My First Twilio Account**, Account SID starts with
   **ACe3da14**) with the account switcher.
2. Open **Messaging › Settings › Geo permissions**.
3. Write down which countries are turned on for texting. I expect **United States** and
   **Canada** only. Don't change any switch; just tell me if others are on or either is off.

## Report

Give me one short report with these headings, using exactly what the Console showed:

- **Subaccount checked** (name and the first 8 characters of its SID)
- **Customer profiles** (name, SID, status, last updated, errors)
- **A2P messaging profile** (name, SID, status, last updated, errors)
- **Brands** (or "none")
- **Campaigns** (or "none")
- **Numbers and hosting orders** (or "none")
- **Geo permissions for texting**
- **Anything else** I should know (banners, emails mentioned, deadlines), word for word
