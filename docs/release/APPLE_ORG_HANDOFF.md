# Apple account is now Sundeck Pro, LLC: check it (Claude in Chrome)

**Use this only after Apple approves the conversion.** As of 2026-11-29 it's still waiting on
Apple (the approval that day was Twilio's).

Paste everything below the line into Claude in Chrome. Sign in first, in one tab, to
https://appstoreconnect.apple.com with the Apple Account that holds the developer membership
(the Account Holder). It takes about 10 minutes and needs no secret values from you. When it
finishes, paste its report back to Claude Code.

Why: once Apple approves converting the individual
developer membership to the organization Sundeck Pro, LLC. Apps, ratings and testers carry over,
but the conversion can leave new agreements waiting for the Account Holder to accept. Until they
are accepted, Apple blocks TestFlight uploads and App Review submissions. Our builds also rely
on the team ID staying `C7HQJY52SV` and the upload key staying active, so this checks both.

---

You're helping me check my Apple developer account after Apple converted it from an individual
to my company, Sundeck Pro, LLC. Mostly you look and report. The only things you may press are
listed in the steps.

## Rules

1. **Never type, read out, copy, or download a password, a code, or a key file** (`.p8`). If a
   page asks for one, or for a two-factor code, stop and ask me.
2. **Don't create, revoke, or delete anything**: no keys, users, certificates, apps, or
   versions. Don't change prices, countries, or release settings.
3. **Stop and ask me before** accepting any agreement, entering bank or tax details, or pressing
   anything not in these steps. Tell me what the screen says first.
4. If you see an error, a warning, a red or yellow banner, or something these steps don't
   cover, copy it **word for word** and ask me. Don't guess.

## Step 1: Membership details

1. Open https://developer.apple.com/account and scroll to **Membership details**.
2. Write down exactly: **Entity name**, **Entity type** (I expect Organization), **Team ID**
   (I expect `C7HQJY52SV`), **Program**, **Enrolled as**, **Annual fee** and **Expiration
   date**, and my **Role** (I expect Account Holder).
3. If any banner on this page asks to review or accept something, copy it word for word.

## Step 2: Agreements, tax and banking

1. Open https://appstoreconnect.apple.com/business (App Store Connect › **Business**).
2. For every agreement listed (for example Free Apps, Paid Apps), write down its name, its
   status (Active, Pending User Info, New, Expired), and its effective dates.
3. Write down the status of the **Tax** and **Banking** sections, and the legal entity name
   shown there.
4. **If an agreement says it needs to be reviewed or accepted:** open it, tell me its title and
   the first lines of its summary, and stop. I'll decide. Don't accept it yourself.
5. Don't fill in bank or tax forms. Our app is free, so only the Free Apps agreement must be
   active; tell me what the others ask for.

## Step 3: The app's record

1. Open https://appstoreconnect.apple.com/apps and open **Sundeck Pro**.
2. Write down the versions shown on the left with their status (I expect 1.0.7 Waiting for
   Review, In Review, or Ready for Distribution).
3. Open the newest version and scroll to **Copyright**. Write down what it says (I expect
   `© 2026 Sundeck Pro, LLC`). Don't edit it.
4. Open **App Information** in the left column. Write down any banner and the **Content
   Rights** answer. If a section about **Trader status** or the **Digital Services Act** is
   there, write down its status. Don't fill it in (the app is United States only).

## Step 4: The upload key

1. Open https://appstoreconnect.apple.com/access/integrations/api (Users and Access ›
   **Integrations** › App Store Connect API › **Team Keys**).
2. For each key, write down its **Name**, **Key ID**, **Access**, and whether it is **Active**
   or Revoked. Key IDs are not secret, but don't download anything. Don't press Generate,
   Revoke, or Download.

## Step 5: The public App Store page

1. Open https://apps.apple.com/us/app/id6824555420.
2. Scroll to **Information** and write down the **Seller** and **Provider** lines (I expect
   Sundeck Pro, LLC, though Apple can take a few days to update this).
3. Write down the developer name shown under the app's title.

## Report back

```text
MEMBERSHIP: entity name <...>, type <...>, team ID <...>, role <...>, expires <...>
MEMBERSHIP BANNERS: <none | word for word>
AGREEMENTS: <name: status, dates; one per line>
TAX: <status>   BANKING: <status>   LEGAL ENTITY SHOWN: <...>
AGREEMENTS WAITING FOR ME: <none | title and summary>
APP VERSIONS: <version: status; one per line>
COPYRIGHT ON NEWEST VERSION: <...>
APP INFORMATION BANNERS / TRADER STATUS: <none | word for word>
API KEYS: <name, key ID, access, Active | Revoked; one per line>
APP STORE SELLER: <...>   PROVIDER: <...>   DEVELOPER NAME: <...>
ERRORS OR WARNINGS: ... (word for word)
```
