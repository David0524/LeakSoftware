# Stripe live mode: the last four items (Claude in Chrome)

Paste everything below the line into Claude in Chrome. Sign in first to
https://dashboard.stripe.com as the Sundeck Pro account's owner, and have the LLC's EIN letter
(IRS CP 575) and the business bank account's details next to you. It takes about 15 minutes.
When it finishes, paste its report back to Claude Code.

What it covers (`docs/OWNER_TODO.md`, Stripe live mode and refunds):

1. A payout bank account, so subscription money leaves Stripe. **You type the bank details.**
2. The legal business name checked against the EIN letter. **You make any change.**
3. The two Connect acknowledgements. **Chrome summarizes them; you read and accept.**
4. `charge.refunded` added to the live **Sundeck Pro Customers** webhook, so refunds a shop makes
   in its own Stripe dashboard show on the invoice. **Chrome does this one.**

---

You're helping me finish setting up my company's Stripe account, **Sundeck Pro**, in **live
mode**. I'm here to type anything sensitive and to accept legal terms myself.

## Rules

1. **Make sure you're in live mode** (no "Test mode" or "Sandbox" label, no orange banner) on the
   **Sundeck Pro** account before every step. If you're not sure, stop and ask.
2. **Never type, read out, or copy** a bank account or routing number, a tax ID, an API key, a
   webhook signing secret, a password, or a verification code. When a page needs one, stop and
   tell me; I'll type it.
3. **Don't accept any agreement, acknowledgement, or terms yourself.** Summarize it and stop.
4. **Don't change the legal business name, the business address, or tax details yourself.**
   Report what you see and stop.
5. **Don't delete, disable, or roll anything** (webhooks, keys, accounts, products, prices).
   Change only what step 4 says.
6. If you see an error, a warning, a banner, or something these steps don't cover, copy it
   **word for word** and ask me. Don't guess.

## Step 1: Payout bank account

1. Open https://dashboard.stripe.com/settings/payouts.
2. Write down what it shows for **external accounts** (banks or cards, with only the last four
   digits and the bank's name) and the **payout schedule**.
3. **If there's no bank account:** press **Add bank account** (or the equivalent) and stop. Tell
   me the form is open. I'll type the details and finish it. When I say "done", reload the page
   and write down the bank name, the last four digits, and its status.
4. Write down any banner on the page (for example about verification or payouts being paused).

## Step 2: Legal business name

1. Open https://dashboard.stripe.com/settings/account (Settings › Business › **Account
   details**, or **Business details** on newer dashboards).
2. Write down exactly: **Legal business name**, **business type/structure**, the **business
   address**, the **statement descriptor**, and the **public business name**. (I expect the legal
   name to show something like "SUNDECK PRO COLE IZHAKY MBR % COLE IZHAKY MBR".)
3. Stop and ask me to read the legal name off my EIN letter (CP 575): only the name line, not the
   EIN. Tell me whether the two match exactly.
4. **If they don't match:** tell me where the Edit button for the legal name is, and what Stripe
   says will happen if it's changed (for example, re-verification). Don't edit it. I'll decide
   and make the change myself.

## Step 3: The two Connect acknowledgements

1. Open https://dashboard.stripe.com/settings/connect (Connect › **Settings**). Look for the
   acknowledgements or the to-do list on that page (Stripe calls them something like **Negative
   balance liability** and **Ongoing seller compliance** / **Platform responsibilities**). Also
   check https://dashboard.stripe.com/connect/tasks if it exists.
2. For each one, write down its **title**, whether it's marked optional or required, whether
   it's already accepted, and a **plain summary in 3 to 5 lines** of what Sundeck Pro agrees to
   (for example, who pays if a connected shop's balance goes negative).
3. Don't press Accept, Agree, Confirm, or a checkbox. Stop and let me read them.

## Step 4: `charge.refunded` on the Sundeck Pro Customers webhook

1. Open https://dashboard.stripe.com/webhooks (Developers › **Webhooks**, or **Workbench ›
   Webhooks** on newer dashboards). Make sure you're in **live mode**.
2. Write down every endpoint: its name or description, URL, whether it listens to **Your
   account** or **Connected accounts**, its status, and how many events.
3. Open **Sundeck Pro Customers**: the **Connected accounts** endpoint whose URL is
   `https://sundeckpro.com/api/stripe/webhook`. If there's more than one candidate or none, stop
   and ask.
4. Write down its current event list. I expect: `account.updated`,
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `payment_intent.succeeded`,
   `payment_intent.payment_failed`.
5. If `charge.refunded` is missing: **⋯ › Update details** (or **Edit destination** / **Select
   events**), search `charge.refunded`, tick it, keep every event already ticked, and **Update
   endpoint** / **Save**. Don't change the URL, the API version, or "listen to".
6. Reload and write down the event list again. Don't open or reveal the signing secret.
7. Don't touch the other endpoint (**Sundeck Pro**, events from Your account).

## Report back

```text
MODE: live, account <name shown at top left>
PAYOUTS: bank <bank name, last 4, status | none>, schedule <...>, banners <none | word for word>
LEGAL NAME IN STRIPE: <exactly as shown>
LEGAL NAME ON EIN LETTER (from me): <...>   MATCH: <yes | no>
IF NO MATCH, WHAT STRIPE SAYS ABOUT CHANGING IT: <...>
BUSINESS TYPE / ADDRESS / STATEMENT DESCRIPTOR / PUBLIC NAME: <...>
CONNECT ACKNOWLEDGEMENTS:
  <title>: <optional | required>, <accepted | not yet>, summary: <3 to 5 lines>
  <title>: ...
WEBHOOKS: <name, URL, your account | connected accounts, status, event count; one per line>
SUNDECK PRO CUSTOMERS EVENTS BEFORE: <...>
SUNDECK PRO CUSTOMERS EVENTS AFTER: <...>
ERRORS OR WARNINGS: ... (word for word)
```
