# The Sundeck Pro demo film (plan)

Owner, 2026-12-16: "We need to make a demo video. Use real screenshots and screen recordings from
the app that you record yourself. Include the liquid glass and all of that. Make this
instructional, but also extremely professional, and engaging. Use ThreeJS or Blender to model a
phone as you show the demo. Think of this like a modern SaaS demo. Use our colors. Move at a
normal pace - not too fast. Research your own references!!! I think a walk through of the tech
going through, billing, reports, customer communication, and managing techs and routes. We have a
lot of features and I don't want to overdo it."

This is a third film, separate from the launch film (`launch-video.md`): that one sells, this one
teaches. It's built new in `apps/video/demo/`; it reuses only the brand fonts, `brand/tokens.json`
and the Chromium helper.

## 1. References, and what we take from each

- **Notion, "Meet Notion Calendar"** and **Figma, "Figma for Beginners"**: follow one real piece of
  work through a realistic day instead of listing features. We follow one leak detection job
  (Cindy Barnes, 3275 E Culver St) from On My Way to paid.
- **Miro, "Master Miro in 3 Minutes"** and **Intercom, "Fin"**: numbered chapters around the
  buyer's workflow make a longer video feel short, and the agenda up front tells the viewer what's
  coming. Five chapters, numbered 01–05, with an agenda card after the title.
- **Stripe, "The New Stripe Connect"** and **Linear, "Intro to Linear"**: clean motion, crisp real
  UI, a calm confident voice, minimal type. One idea per shot; the camera pushes in on what matters
  and holds still while you read.
- **Apple's iOS 26 and iPhone films**: the device floats in a soft studio, turns a few degrees as
  the story moves, and the screen is always the real thing. Liquid Glass shows best in motion
  (tab bar, sheets, segmented controls), so the iPhone footage is a real screen recording, not
  stills.
- **Superside / Vidico roundups**: keep homepage demos short, show the real interface with
  realistic data, and slow down enough that each action reads. Vidico argues for stylized UI; we
  keep the real recordings (the owner asked for them) and get the polish from the 3D staging, the
  type and the edit.
- **ServiceTitan's overview video** (the category's best known): office, field and customer in
  one story. We do the same, in about three minutes rather than a sales call.

## 2. Shape

About 3 minutes, 16:9, 1920 × 1080 at 30 fps, narrated, with the music under it.

| | Chapter | Shows |
|---|---|---|
| | Title, agenda | The logo, "Run the whole job from one app.", the five chapters |
| 01 | The technician's day | iPhone: Today, Mark Complete, On My Way, Start, the checklist, a pressure test, a finding pinned on the pool, a photo |
| 02 | Reports | iPhone: Write Draft, Review with Customer and the signature; the homeowner's report on their phone |
| 03 | Billing | iPhone: the quote from the price book, signed on the spot, the invoice, the payment; the office's Invoices |
| 04 | Customers | iPhone: the text thread from the company number; the office's Messages |
| 05 | Techs and routes | Website: Today with every tech, a job dragged onto a tech's day, Optimize ("18 min less driving"); the iPhone's Schedule |
| | End | "Less paperwork. More pools.", Start Free Trial, sundeckpro.com |

Deliberately left out (owner: "I don't want to overdo it"): pool service and chemicals, the
dashboard's charts, mass email, settings, the price book editor, maps and photos markup.

## 3. Look

- **Studio:** the light role's background (`#F2F2F7`), a little brighter behind the subject, a soft
  shadow. No gradients on brand art.
- **The iPhone:** modeled in Three.js (`demo/stage/phone.js`): an aluminum frame close to the
  brand's navy, black glass front, Dynamic Island, cover glass with studio reflections, the
  buttons and the camera plateau. The real recording plays on its screen.
- **The website:** a floating browser window with a drawn toolbar; the mouse pointer and click
  rings are drawn in the film from where the recording's mouse went.
- **Type:** Barlow Semi Condensed 800 for titles, Public Sans for the rest. Navy and water blue
  carry it; safety orange only for chapter numbers, one word of the title and the end card's Start
  Free Trial.
- **Captions** teach: a numbered step, a short title in Title-free sentence case, one line of
  detail. Beside the phone, or on a frosted card over the website.
- **Pace:** each shot holds at least as long as its narration plus about 1.5 seconds; the camera
  moves slowly and stops before the viewer has to read.

## 4. Sound

- **Voice:** Kokoro (open weights, Apache 2.0), voice `af_heart`, from `demo/narration.json`. Each
  line was checked by transcribing it back (faster-whisper); "tech's" was heard as "text", so
  the script says "technician". The owner can replace any line with an ElevenLabs read of the same
  text (a .wav of the same name in `build/demo/voice/`).
- **Music:** made in code (`demo/score.py`): 100 BPM in D major, pad, plucked arpeggio, sub bass,
  soft kick and hats, a swell and hit into each chapter, a held chord at the end. It steps back
  about 9.5 dB under each line. The mix is -16 LUFS with peaks under -1 dBFS.

## 5. How it's made

In `apps/video` (cloud sessions add `NODE_USE_ENV_PROXY=1` to anything that reaches the dev
project):

1. `pnpm demo:reset -- --apply` (repository root), then `node demo/seed.mjs --apply`: a fresh day
   for the demo shop, a stand-in company number so texting shows as working (nothing is sent), and
   Cindy Barnes's text thread.
2. The iPhone: push a change to `apps/ios/AppHost/UITests/DemoVideoTests.swift` or run
   `.github/workflows/demo-video-iphone.yml`. It signs in as Jake Turner in the iPhone 17 Pro
   simulator (iOS 26), walks his day while `simctl io recordVideo` records, and saves
   `iphone.mp4`, `recording-start.txt` and `steps.txt`. Then `gh run download <id> -n
   demo-video-iphone -D build/demo/iphone`.
3. The website: `node demo/capture-web.ts` records the office scenes at 2880 × 1800 (the page at
   2× zoom, recorded with Chromium's screencast) and the customer pages as tall phone pictures.
4. `node demo/seed.mjs --undo` removes the stand-in number.
5. `python3 -I demo/narrate.py` (the voice), `node demo/prepare.ts` (frames), `node demo/render.ts
   --timeline`, `python3 demo/score.py` (the mix), then `node demo/render.ts` →
   `out/sundeck-pro-demo.mp4`. `--stills 12,40` renders single frames to look at.

Videos stay out of the repository.
