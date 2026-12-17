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
  coming. Five chapters, numbered 01–05 in each caption (no agenda card: it has to fit a minute).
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
  one story. We do the same, in under a minute rather than a sales call.

## 2. Shape

Under a minute (owner, 2026-12-17: "keep it under a minute long"), about 57 seconds, 16:9,
1920 × 1080 at 60 fps ("everything should be extremely smooth"). Two versions of the same edit:

- **Voiceover** (`sundeck-pro-demo-voiceover.mp4`): narration and music. Each spoken phrase is
  captioned word by word beside the phone (or on a glass pill over the browser): the word being
  said in water blue, the words before it in navy, the ones still to come faint. While a line is
  spoken the shot shows only its chapter's label.
- **Music** (`sundeck-pro-demo-music.mp4`): no voice, the music at full level, and one short
  headline per shot in larger type ("One tap: On My Way."), so a muted viewer isn't reading the
  whole time (owner: "keep brief lines or punchy phrases").

| | Chapter | Shows |
|---|---|---|
| | Title | The logo and "Run the whole job from one app." |
| 01 | The technician's day | iPhone: Today, On My Way, the checklist, a pressure test, a finding pinned on the pool |
| 02 | Reports | iPhone: Write Draft; the homeowner's report on their phone (no signature: owner, 2026-12-17, "Almost no one uses it") |
| 03 | Billing | iPhone: the quote, the invoice and the payment |
| 04 | Customers | iPhone: the text thread; the office's Messages |
| 05 | Techs and routes | Website: a job dragged onto a tech's day, then Optimize ("17 min less driving") |
| | End | The 3D mark (the logo-3d clip) lands as a card beside the Sundeck Pro wordmark, "Less paperwork. More pools.", Start Free Trial, sundeckpro.com, and the App Store and Google Play badges |

Deliberately left out (owner: "I don't want to overdo it"): pool service and chemicals, the
dashboard, mass email, settings, the price book editor.

## 3. Look

- **Studio:** the light role's background (`#F2F2F7`), a little brighter behind the subject, a soft
  shadow.
- **The iPhone:** modeled in Three.js (`demo/stage/phone.js`): an aluminum frame close to the
  brand's navy, black glass front, Dynamic Island, cover glass with studio reflections, the
  buttons and the camera plateau. The real recording plays on its screen.
- **The website:** on a 3D laptop in the same studio (owner, 2026-12-17): silver aluminum, a
  black glass display with a notch, a menu bar and browser toolbar drawn over the recording,
  black keys and a trackpad. The web run opens wide on the whole laptop, then pushes in to the
  page. The pointer and click rings are drawn from where the recording's mouse went; the office
  is filmed at 1440 × 900 at 2× (CSS zoom scaled a drag's offset, so the card left the pointer).
- **Motion:** the camera runs one smooth curve (monotone cubic) through every shot's pose, so it
  never stops between shots; the phone and the laptop slide past each other where one hands
  over to the other; a jump within a recording dissolves on the screen.
- **Type:** Barlow Semi Condensed 800 for titles and captions, Public Sans for the rest. Navy and
  water blue carry it; safety orange only for the title's highlight, and Start Free Trial is white
  on Safety Deep (brand/BRAND.md).

## 4. Sound

- **Voice:** Kokoro (open weights, Apache 2.0), voice `af_heart`, from `demo/narration.json`, nine
  short lines (35 s of speech). Each line was checked by transcribing it back (faster-whisper);
  `demo/words.py` takes each word's time from the same transcription for the captions.
- **Music** (`demo/score.py`): a laid-back tropical house groove, the kind of bed SaaS demos use
  (mid-tempo, instrumental, steady, no drops) with a beach feel (owner: "maybe you could make it a
  little beachy"; "you tend to include a lot of like chimes and weird things"). 108 BPM in D
  major: a strummed acoustic guitar on a syncopated island rhythm, a warm pad, a round bass, a
  soft four-on-the-floor kick, a light clap, a swung shaker and congas; the pad and guitar pump
  gently with the kick. No chimes, risers or hits. The voiceover mix steps the music back about
  9.5 dB under each line; both versions are -16 LUFS with peaks under -1 dBFS. References: stock
  libraries' "tech corporate" beds (90–115 BPM) and tropical house production guides (Splice,
  Native Instruments: 100–115 BPM, plucks, guitar, shakers, no big drops).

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
3. The website: `node demo/capture-web.ts office-messages office-dispatch customer-report`
   records the office scenes at 1920 × 1200 (the page at 4/3 zoom, Chromium's screencast) in
   slow motion (three times slower, played back at speed, for three times the frames) and the
   customer report as a tall phone picture.
4. `node demo/seed.mjs --undo` removes the stand-in number.
5. The closing clip: `gh run download <logo-3d run> -n logo-3d`, then its last 8.5 seconds made
   60 fps with ffmpeg's `minterpolate` into `build/demo/logo3d/logo60.mp4`.
6. `python3 -I demo/narrate.py` (the voice), `python3 -I demo/words.py` (word times), `node
   demo/prepare.ts` (frames), `node demo/render.ts --timeline`, `python3 demo/score.py` (both
   mixes), then `node demo/render.ts` and `node demo/render.ts --version music` →
   `out/sundeck-pro-demo-voiceover.mp4` and `out/sundeck-pro-demo-music.mp4`. `--stills 12,40`
   renders single frames to look at.

Videos stay out of the repository.
