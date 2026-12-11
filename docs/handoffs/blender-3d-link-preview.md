# Handoff: how the 3D link-preview animation is made with Blender

Written for another project that wants the same thing: a looping 3D clip of its logo that plays
inside iMessage link previews. Everything here comes from how Sundeck Pro does it today.

## What it is

When someone pastes a sundeckpro.com link into Messages, the preview plays a 12-second loop.
The Sundeck Pro mark is a drop of clear glass with blue wave bands and a glowing orange dot. It
sits over a tropical infinity pool by day. The mark holds face-on for about 2 seconds, then
turns one full turn and comes back to face-on. The loop has no visible seam.

- Scene: written as Python scripts that run in Blender (no `.blend` file is kept in git).
- Renderer: Blender 4.2.3, Cycles, on CPU.
- Render farm: GitHub Actions, 20 Linux runners in parallel, run by hand.
- Output: an MP4 plus a JPG poster, copied into the website's `public/og/` folder.

## Files in this repository

| File | What it does |
| --- | --- |
| `apps/video/logo3d/blender/scene.py` | Builds the mark from the brand SVG: glass drop, wave layers, glowing dot. Also the older night-sea scene (no longer rendered). |
| `apps/video/logo3d/blender/scene_day.py` | The clip in use. Runs `scene.py` up to its `# Light` section to get the mark, then adds the day sky, pool, sea, palms, camera, motion and render settings. |
| `apps/video/logo3d/stills/stills.py`, `post.py` | High-resolution still renders of the mark (posters, app icon tests). Not needed for the clip. |
| `.github/workflows/logo-3d.yml` | Renders the 360 frames across 20 runners and encodes the MP4s and poster. |
| `.github/workflows/logo-stills.yml` | Renders the stills. |
| `apps/web/src/lib/share-preview.ts` | Adds `og:video` and `og:image` to the website's pages. |
| `apps/web/public/og/sundeck-pro.mp4`, `.jpg` | The files the preview actually loads. |

Copy `scene.py` and `scene_day.py` as a starting point, then change the parts listed under
"What to change for a new brand".

## Step 1: Build the logo in 3D from the brand SVG

`scene.py` never redraws the logo by hand. It imports the brand's SVG, so the 3D mark always
matches the real logo.

1. Turn on Blender's SVG importer and import the file:
   ```python
   bpy.ops.preferences.addon_enable(module="io_curve_svg")
   bpy.ops.import_curve.svg(filepath=SVG)
   ```
2. Sort the imported curves into layers by their fill color (`layer_of()`): orange is the dot,
   blue is the body, white is the cut-out shapes. Your logo will need its own color rules.
3. Scale everything so the mark is a known height (`PIN_H = 2.2` units), center it, and stand
   it upright (`rotation_euler = (90°, 0, 0)`; the SVG lies flat).
4. Turn curves into meshes with `to_mesh()`: give the curve an extrude and bevel, then bake it
   into a mesh with `bpy.data.meshes.new_from_object(...)`.
5. Shape the glass drop so it reads as water, not cut glass:
   - The bevel is the whole thickness, so the edge is fully round.
   - A voxel remesh (0.008) gives it even geometry.
   - Each vertex is pushed outward more the further it is from the edge (a KD-tree of the
     outline finds that distance), so the faces swell like a lens.
   - A smooth modifier on depth only removes any ridge down the middle.
6. Put the wave bands inside the glass as five thin layers, one behind another, so they show
   depth as the mark turns.
7. Parent everything to one empty (`pin`), and gather the parts in a collection
   (`pin_parts`). Light linking uses that collection so some lights hit only the logo.

Materials (all Principled BSDF):

- Clear glass: white, roughness 0, IOR 1.45, transmission 1, a light coat, a thin film for a
  faint rainbow at the edges, and a little dispersion (0.15).
- Wave bands: solid brand blue. The day clip removes their bump and subsurface because they
  looked grainy through the glass at 1080p.
- Dot: orange with emission strength about 2.1, plus a small point light inside it so its glow
  lands on the waves and the inside of the glass.

`set_input()` sets node inputs by trying several names, because Principled BSDF input names
changed between Blender versions (for example "Transmission" became "Transmission Weight").
Keep using it if you might change Blender versions.

## Step 2: Build the scene around it

`scene_day.py` runs the first part of `scene.py` with `exec()` (cut at the `# Light` comment)
and then builds its own world. If you rename or remove that comment the script stops with a
clear error.

- **Sky:** drawn with shader nodes, not Blender's physical sky (its horizon looked like beige
  haze). A color gradient by height, a warm glow around the sun, noise clouds that fade toward
  the horizon, and cumulus banks only off to the sides so the glass has clear blue behind it.
- **Sun:** a sun lamp, placed off-frame to the left.
- **Pool:** turquoise water over a floor with drawn caustics (two moving Voronoi patterns,
  warped by noise). An infinity edge with a thin bright lip.
- **Sea:** a large plane beyond the edge, turquoise toward the horizon. Sun glitter is drawn as
  sparse points in a band on the sun's side, each flashing three times per loop.
- **Palms:** built from code (fronds and trunks); only their tips reach into the top corners.
- **Lights for the logo only:** two soft strip lights and a reflector that rides with the
  camera, all limited to `pin_parts` with light linking (Blender 4.0+). They keep the glass
  edges bright so clear glass doesn't disappear against a bright day. The reflector is hidden
  from camera, glossy and transmission rays so it never shows up as a hard rectangle.

## Step 3: Make it loop perfectly

The loop is 360 frames at 30 fps (12 seconds). Frame 361 would be identical to frame 1, so the
encoder just plays frames 1 to 360 on repeat with no crossfade.

The rule: **everything that moves must move on exactly that 360-frame period.**

- All motion is driven by drivers using `T = (frame-1)/360`, which runs 0 to 1 over the loop.
- The turn: `x - 4/3·sin(x) + sin(2x)/6`, where `x = T·2π`. That is exactly one full turn per
  loop. Its speed is zero at face-on and rises very slowly, so the mark holds still face-on for
  about 2 seconds, then turns faster round the back to make up for it. No jerk anywhere.
- The camera drifts about 5.5 degrees each side for parallax, multiplied by the same ease so it
  is still during the hold.
- Moving textures (caustics, sea swell) use 4D noise. The 4th coordinate travels round a circle
  once per loop (`loop_vector()`), so the texture drifts and comes back to where it started.
- If the textured object is scaled (the sea plane is huge), divide the circle's radius by the
  scale. Without that, the noise was redrawn almost from scratch each frame and the sea
  flickered.
- Glitter points flash on fixed phases, never a new random pattern each frame.

Keep every driver a **simple expression** (only math like `sin`, `cos`, `radians`). Blender
evaluates those without running Python, so they work in background renders on any machine
without "auto-run scripts" turned on. `scene_day.py` checks this and stops if any driver is
not simple.

The camera: 42 mm lens, f/2.4 depth of field focused on the logo. Wider apertures (f/1.2)
turned the far sea glints into big bokeh discs that looked like snow.

## Step 4: Render settings

Set at the end of `scene_day.py`:

- Cycles, CPU, 96 samples for the final clip (default 160), adaptive sampling on.
- OpenImageDenoise on.
- Bounces: total 16, transmission 16, glossy 8, transparent 16. Glass needs the high
  transmission count or it goes dark.
- Indirect clamp 8 and glossy blur 0.5 to cut fireflies.
- Compositor: one Fog Glow glare node (threshold 1.2) for a soft bloom around the dot and sun
  glints only.
- Exposure -0.4, so the dot keeps its brand orange.
- Output PNG frames named `f0001.png`, `f0002.png`, ...

Command-line options (everything after `--`):

```bash
blender -b -P apps/video/logo3d/blender/scene_day.py -- --out frames --frames 1-18 --samples 96 --res 1920x1080
```

Useful options: `--still 1,120` renders single frames; `--step 10` renders every 10th frame;
`--res 960x540` and `--samples 32` for quick previews; `--blend scene.blend` also saves the
scene so you can open it in Blender's UI; `--time twilight` renders the dusk version. Most look
settings (`--fstop`, `--sky`, `--sunpower`, `--glitter`, `--caustics`, `--reflector`,
`--dotglow`, `--exposure`) can be tuned from the command line without editing code.

## Step 5: Render on GitHub Actions

A frame takes about 12 minutes at 1080p and 96 samples on a 4-core runner, so 360 frames is
about 72 hours of CPU. GitHub's macOS runners have no GPU that Cycles can use, so the workflow
splits the work instead:

1. 20 Linux jobs in a matrix (GitHub's limit at once), 18 frames each. Each job:
   - restores Blender 4.2.3 from the Actions cache, or downloads it from download.blender.org;
   - installs the X libraries Blender needs even in background mode (`libxi6 libxxf86vm1
     libxfixes3 libxrender1 libgl1 libxkbcommon0 libsm6`);
   - renders its 18 frames and checks that exactly 18 files came out;
   - uploads them as an artifact.
2. `fail-fast: false`, so one failed chunk can be re-run on its own. Timeout 340 minutes per job.
3. An encode job downloads all chunks, checks there are 360 frames, and runs ffmpeg.

Total wall time is about 4.5 hours. Run it by hand only (Actions → 3D logo clip → Run
workflow). An earlier version also ran on push, and a merge started a second full render that
held up the real one.

## Step 6: Encode for iMessage

```bash
# Master, kept for other uses
ffmpeg -framerate 30 -i frames/f%04d.png -c:v libx264 -profile:v high -level 4.2 \
  -pix_fmt yuv420p -preset slower -crf 16 -movflags +faststart -an sundeck-pro-1080p.mp4
```

```bash
# The link-preview clip: 1080p frames scaled to 720p, bitrate capped
ffmpeg -framerate 30 -i frames/f%04d.png -vf "scale=1280:720:flags=lanczos" \
  -c:v libx264 -profile:v high -level 4.0 -pix_fmt yuv420p -preset slower -crf 21 \
  -maxrate 3M -bufsize 6M -movflags +faststart -an sundeck-pro.mp4
```

```bash
# Poster image: frame 1 (face-on), 1200 x 630
ffmpeg -i frames/f0001.png -vf "scale=1200:675:flags=lanczos,crop=1200:630:0:22" -q:v 2 sundeck-pro.jpg
```

What matters for Messages:

- H.264, `yuv420p`, no audio track.
- `-movflags +faststart` so it can start playing before it finishes downloading.
- Keep the file small (ours is about 2 MB; aim under about 4.5 MB). Messages may skip large
  videos.
- Render at 1080p and scale down to 720p: it looks sharper than rendering at 720p.

## Step 7: Put it on the website

Copy the MP4 and JPG into the site's public folder and add Open Graph tags. In Next.js
(`apps/web/src/lib/share-preview.ts`):

```ts
openGraph: {
  images: [{ url: "/og/sundeck-pro.jpg", width: 1200, height: 630, alt: "Sundeck Pro" }],
  videos: [{ url: "https://sundeckpro.com/og/sundeck-pro.mp4", type: "video/mp4", width: 1280, height: 720 }],
},
twitter: { card: "summary_large_image", images: ["/og/sundeck-pro.jpg"] },
```

- `og:video` must be a full absolute URL pointing straight at the MP4. Next.js makes image URLs
  absolute but not video URLs, so write it out in full.
- `og:image` is the fallback wherever video doesn't play (most apps other than Messages).
- Apple documents this in Technical Note TN3156.
- Only our own marketing pages use the clip. Pages that show a customer's document (reports,
  quotes, invoices) get their own still card instead; a test checks they never include
  `og:video`.
- Messages caches previews. To see a new clip, test with a link it hasn't seen (add a query
  string like `?v=2`).

## How we checked each version before shipping

Full renders take hours, so every change was previewed first:

1. Render a few key frames (`--still 1,120`) at full 1080p and 96 samples, and look at them.
   Frame 1 is the face-on hold; frame 120 is mid-turn.
2. Render the whole loop at low resolution and low samples, and compare frame to frame to see
   if anything moves that shouldn't (flicker, glints jumping).
3. Check the seam: frame 360 should run smoothly into frame 1. The difference between them
   should be about the same as between any two neighboring frames.
4. Show the owner a preview, and only start the full render after they approve it.

## Problems we hit, and fixes

| What we saw | Cause | Fix |
| --- | --- | --- |
| Logo looked grainy, "sandpaper" at 1080p | Noise bumps and subsurface on the dot and waves, made for the night scene | Removed bumps and subsurface; smoothed the wave meshes with a Laplacian smooth modifier |
| Sea flickered ("spazzing") | Loop circle for the noise not divided by the plane's huge scale | Divide the radius by the object's scale |
| Sea glints like "specks or snow" | f/1.2 turned far glints into bokeh discs | f/2.4 |
| Sparkles too many and too fast | Glints spread evenly and re-randomized | A third as many, only in a band toward the sun, each flashing slowly three times per loop |
| Glass disappeared against the bright day | Nothing bright for clear glass to reflect | Strip lights and a camera-mounted reflector, linked to the logo only |
| Hard white bar across the dot | The reflector's rectangle seen in glossy reflections | Hide the reflector from glossy and transmission rays |
| Beige haze behind the logo | Blender's physical sky model | Hand-built gradient sky |
| Mark turning while face-on | Turn speed not zero at face-on | The eased turn formula above, flat as x⁴ at face-on |
| A second render started on merge | Workflow ran on push | Run by hand only (`workflow_dispatch`) |

## What to change for a new brand

1. Point `SVG` in `scene.py` at your logo, and rewrite `layer_of()` to sort its shapes by your
   colors.
2. Change the materials' colors to your brand colors (read them from your token file if you
   have one; don't hardcode them in several places).
3. Pick your own backdrop. The pool, sea and palms are all in `scene_day.py` and can be removed
   or replaced; keep the loop rules from Step 3 for anything that moves.
4. Keep the render, encode and website steps as they are; they work for any clip.
5. Start with quick previews (`--res 960x540 --samples 32 --step 10`) on your own machine
   before using the 20-runner render.
