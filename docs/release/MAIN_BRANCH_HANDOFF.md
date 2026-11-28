# One home branch: `main` (Claude in Chrome)

Paste everything below the line into Claude in Chrome. Have two tabs signed in first: GitHub
(https://github.com, the account that owns `David0524/LeakSoftware`) and Vercel
(https://vercel.com, the account with the Sundeck Pro website). It takes a few minutes and
needs no secret values from you. When it finishes, paste its report back to Claude Code.

Why (owner, 2026-11-28, "Ok"): the work split across two branches from Nov 24 to Nov 28
(`main` and `claude/cool-keller-efjc00`) and had to be merged back by hand. Both now hold the
same commit. Making `main` the only home, for GitHub and for the live website, stops it
happening again.

---

You're helping me change two settings so my company's code has one main branch. Change nothing
else.

## Rules

1. **Never type, read out, or store a password, token, or key.** If a page asks for one, stop
   and ask me.
2. **Stop and ask me before** deleting anything, renaming any branch, or pressing anything not in
   these steps. Tell me what the screen says first.
3. If you see an error, a warning, or something these steps don't cover, copy it **word for
   word** and ask me. Don't guess.

## Step 1: GitHub's default branch

1. Open https://github.com/David0524/LeakSoftware/settings (Settings › General).
2. Under **Default branch**, write down which branch it shows now (I expect
   `claude/cool-keller-efjc00`).
3. Press the **switch branches** button (two arrows) next to it, choose **`main`**, and press
   **Update**. GitHub asks to confirm ("I understand, update the default branch"): confirm.
   Don't rename or delete any branch.
4. Reload the page and check the default branch now reads `main`.

## Step 2: Vercel's production branch

1. In Vercel, open the Sundeck Pro website's project (its domain is `leaksoftware-web.vercel.app`;
   tell me the project's name).
2. **Settings › Environments › Production** (on older layouts, **Settings › Git › Production
   Branch**). Write down the branch it shows now.
3. Set **Branch Tracking** (or Production Branch) to **`main`** and **Save**.
4. Open **Deployments**. Find the newest deployment from the `main` branch. If it isn't already
   marked **Production**, open its **⋯** menu, choose **Redeploy**, keep the settings as they
   are, and press **Redeploy**. Wait until it shows **Ready**.
5. Open https://leaksoftware-web.vercel.app and check the page loads.

## Report back

```text
GITHUB DEFAULT BRANCH: was <...>, now <...>
VERCEL PROJECT: <name>
VERCEL PRODUCTION BRANCH: was <...>, now <...>
PRODUCTION DEPLOYMENT: commit <short hash>, branch <...>, status <Ready | ...>
SITE LOADS: <yes | no, what it shows>
ERRORS OR WARNINGS: ... (word for word)
```
