# Android push and automatic Play uploads (Claude in Chrome)

Two pieces of Android setup in one sitting (`README.md` steps 4.4 to 4.5 and step 8; this
replaces `SERVICE_ACCOUNT_HANDOFF.md`):

- **Part A, push:** Firebase's FCM V1 key added to Expo, so the Android app can get push
  notifications. Today it can't.
- **Part B, uploads:** a Google Play service account, so **Actions › Android** builds and uploads
  to internal testing by itself, instead of you uploading each bundle by hand.

Sign in first, in Chrome, with the Google account that owns the Firebase project and the Play
developer account, and to https://expo.dev with the account that owns the `sundeckpro`
organization. Then paste everything below the line into Claude in Chrome. It takes about 20
minutes.

Two keys download along the way. **They are passwords: you handle them, never Claude.** You
upload the first to Expo, paste the second into GitHub, then delete both files.

---

You're helping me set up two things for my Android app, **Sundeck Pro** (package
`com.sundeckpro.app`): push notifications through Expo, and letting GitHub Actions upload builds
to Google Play's internal testing track. Work in this browser. I'm here to confirm and to handle
the key files.

## Rules

1. **Never open, read, copy, upload, or type the contents of a key file**, and never type a
   password or a two-factor code. When a key downloads, tell me the file name and stop until I
   say go on. When a page asks for a key file, stop and tell me; I choose the file myself.
2. **Don't delete, revoke, or disable anything**: no keys, service accounts, apps, users, or
   credentials. If one already exists, tell me what you see and ask.
3. **Stop and ask me before you** accept terms, enable billing, or give any permission beyond
   the ones below.
4. If a screen doesn't match these steps, or shows an error or warning, copy it **word for
   word** and ask me. Don't guess.

## Part A: push notifications (Firebase key to Expo)

### A1. Check Firebase Cloud Messaging is on

1. Open https://console.firebase.google.com and open the project that holds the Android app
   `com.sundeckpro.app` (likely named Sundeck Pro). If there's more than one candidate, ask me.
2. ⚙ **Project settings › General › Your apps**: check `com.sundeckpro.app` is listed. Write
   down the project's name and **Project ID**.
3. **Project settings › Cloud Messaging**: write down what it says under **Firebase Cloud
   Messaging API (V1)** (I expect Enabled). If it says Disabled, open its ⋮ menu or link, enable
   the API in Google Cloud, and come back.

### A2. Check Expo before making a key

1. Open https://expo.dev/accounts/sundeckpro/projects/sundeckpro/credentials.
2. Open **Android › com.sundeckpro.app**. Write down what the **FCM V1 service account key**
   section shows. **If a key is already there, stop and tell me**; we may not need a new one.

### A3. Make the key (Firebase)

1. Back in Firebase › ⚙ **Project settings › Service accounts** › **Firebase Admin SDK**.
2. Press **Generate new private key**, then **Generate key**. A JSON file downloads.
3. Tell me the file's name and **stop**. Don't open it.

### A4. I upload it to Expo

I'll go to the Expo page from A2 › **FCM V1 service account key › Add a service account key**,
choose the file and save. When I say "uploaded", reload the page and write down what the FCM V1
section now shows (for example the service account's email and project). I delete the file
afterwards.

## Part B: automatic uploads to Google Play (service account)

### B1. The service account (Google Cloud)

1. Open https://console.cloud.google.com and select the **same project** as Part A (its Project
   ID from A1).
2. **IAM and admin › Service accounts.** If one named `play-upload` already exists, stop and
   tell me. Otherwise **Create service account.** Name: `play-upload`. Description:
   `Uploads Sundeck Pro Android builds to Google Play`. **Create and continue.** Skip the
   optional role and user steps. **Done.**
3. Write down its email (`play-upload@<project>.iam.gserviceaccount.com`).
4. Open it › **Keys › Add key › Create new key › JSON › Create.** A file downloads. Tell me its
   name and **stop**. Don't open it.

### B2. The API

**APIs and services › Library**, search **Google Play Android Developer API**, open it, press
**Enable** (if it says **Manage**, it's already on). Write down which.

### B3. Permission in the Play Console

1. Open https://play.google.com/console at the developer account level (not inside the app) ›
   **Users and permissions › Invite new users.**
2. Email address: the service account's email from B1.
3. **App permissions › Add app › Sundeck Pro › Apply.** Tick only **Release to testing tracks**
   (under Releases). Leave every account permission off. Don't give Release to production or
   Admin.
4. **Invite user**, and confirm when asked.
5. Back on **Users and permissions**, write down the row for that email (status and access).

## Report back

```text
FIREBASE PROJECT: <name>, project ID <...>, Android app com.sundeckpro.app listed: <yes | no>
FCM API (V1): <Enabled | was disabled, now enabled | ...>
EXPO FCM V1 KEY: before <none | ...>, after <what it shows>
SERVICE ACCOUNT: <email>
PLAY API: <enabled now | was already enabled>
PLAY CONSOLE USER: <email>, <status>, <permissions shown>
KEY FILES DOWNLOADED: <file names, Firebase then play-upload>
ERRORS OR WARNINGS: ... (word for word)
```

---

## Then you (not Claude in Chrome)

1. **GitHub secret:** open
   https://github.com/David0524/LeakSoftware/settings/secrets/actions › **New repository
   secret.** Name: `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`. Secret: open the **play-upload** key file
   in a text editor, copy all of it, paste. **Add secret.**
2. **Delete both key files** from Downloads (the Firebase one after it's uploaded to Expo), and
   empty the Trash.
3. Paste Chrome's report to Claude and say "push key and Play service account added". Claude
   then runs **Actions › Android** with "Upload to Google Play" on (the workflow checks the key
   before uploading) and checks push on the next Android build.

Google can take up to a day to let a newly invited service account upload. If the first upload
says the account has no permission, wait and run it again.
