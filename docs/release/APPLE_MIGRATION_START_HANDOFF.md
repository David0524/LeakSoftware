# Tell Apple to start the move to Sundeck Pro, LLC (Claude in Chrome)

Apple Developer Support (Tyler, case **30000005507191**) wrote on 2026-12-15 that they can start
converting the individual membership to an organization whenever we reply. This handoff checks
Apple's list and replies to that email saying "go ahead".

**Before you paste it, pick a quiet week for the iPhone app.** While Apple moves the account,
the Certificates, Identifiers & Profiles portal is off. Our TestFlight upload signs the app
automatically through that portal (`.github/workflows/testflight.yml`), so **no TestFlight or App
Store upload works until the move finishes**. App Store Connect, App Review and the live app keep
working. If an iPhone fix has to ship first, ship it, then send the reply.

Apple's list, checked against what we have:

| Apple's point                       | Where we stand                                                                                     |
| ----------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1. Two-factor authentication on     | Almost certainly on (App Store Connect requires it); Chrome confirms it in Step 1.                 |
| 2. Public website on the company's domain | `https://sundeckpro.com` is up and names Sundeck Pro, LLC (checked 2026-12-15); Chrome re-checks. |
| 3. Certificates portal off during the move | Affects our TestFlight uploads (above). Nothing else.                                       |
| 4. Legal entity name on all apps    | Wanted: the App Store will show Sundeck Pro, LLC as the seller.                                    |
| 5. Old Sales and Trends reports go away | Nothing to keep: the app is free.                                                              |
| 6. Earnings go to the old bank account | Doesn't apply: free app, no in-app purchases, no earnings.                                      |

Paste everything below the line into Claude in Chrome, signed in to the email account that
received Apple's message (the Apple Account email on the developer membership). It takes about
5 minutes. You'll confirm the email before it's sent. Afterwards, tell Claude Code "Apple
migration started"; when Apple says it's done, run `docs/release/APPLE_ORG_HANDOFF.md`.

---

You're helping me reply to Apple Developer Support so they start converting my individual Apple
developer membership to my company, **Sundeck Pro, LLC**. You check two things, then reply to
their email. I'll confirm before anything is sent.

## Rules

1. **Never type, read out, or copy a password, verification code, or the D-U-N-S number.** If a
   page asks for one, stop and ask me.
2. **Don't change any Apple Account, App Store Connect, or developer settings.** Only look.
3. **Show me the finished reply and wait for me to say "send"** before you press Send.
4. If you see an error, a warning, or something these steps don't cover, copy it **word for
   word** and ask me. Don't guess.

## Step 1: Two-factor authentication

1. Open https://account.apple.com and go to **Sign-In and Security**. If it asks me to sign in,
   stop and let me.
2. Write down what it says for **Two-Factor Authentication** (I expect On) and the Apple Account
   email shown at the top.
3. If it is Off, stop and tell me. Don't turn it on yourself.

## Step 2: The company website

1. Open https://sundeckpro.com in a new tab.
2. Confirm the page loads without an error, and write down where it shows **Sundeck Pro, LLC**
   (for example the footer). Also open https://sundeckpro.com/privacy and confirm it loads.

## Step 3: Find Apple's email

1. In the mail tab, search for `30000005507191`.
2. Open the newest message from Apple Developer Support signed **Tyler**, "We can start the
   migration of your individual membership to an organization membership at any time."
3. If there is a newer message from Apple in the thread, or none matches, stop and tell me what
   you found.

## Step 4: Reply

Press **Reply** on that message (not Forward, not a new email), keep the subject and the quoted
text as they are, and type exactly this above the quoted text:

```text
Hello Tyler,

Thank you. I've reviewed the information and I'm ready to start the migration of my individual
membership to an organization membership for Sundeck Pro, LLC.

1. Two-factor authentication is turned on for my Apple Account.
2. Our organization's website is https://sundeckpro.com. It is publicly available and the domain
   belongs to Sundeck Pro, LLC.
3. I understand that the Certificates, Identifiers & Profiles portal will be unavailable during
   the migration.
4. I understand that the legal entity name, Sundeck Pro, LLC, will be applied to all apps I
   distribute on the App Store.
5. I understand that Sales and Trends reports for the individual membership won't be available
   afterwards.
6. Our app is free and has no in-app purchases, so there are no earnings to redirect.

Please go ahead and start the migration. If you need anything else from me, please let me know.

Thank you,
David
```

If Step 1 or Step 2 didn't match what's in this reply, don't send it; tell me what differs.

Then show me the reply (recipient, subject, and text) and **wait for me to say "send"**. After I
say send, press Send and confirm it appears in Sent.

## Report back

```text
TWO-FACTOR: <On | Off>   APPLE ACCOUNT EMAIL SHOWN: <...>
WEBSITE: <loads | error, word for word>   LLC SHOWN AT: <...>   PRIVACY PAGE: <loads | error>
APPLE EMAIL FOUND: <date, subject>
REPLY: <sent at <time> to <address> | not sent, because ...>
ERRORS OR WARNINGS: <none | word for word>
```
