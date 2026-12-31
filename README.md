# Bloom — a New Year film

A five-minute New Year 2027 short film that plays itself. Four hand-built WebGL worlds,
one continuous cinematic camera move and only a handful of luminous lines that drift
through the scene — from a beating heart of spider lilies, through a moonlit garden and
a single blue flower, out onto a lake of floating lanterns, midnight fireworks and a
finale wish.

Touch or click the cover and the film goes **fullscreen in landscape**, counts **3 · 2 · 1**
and starts on its own — sound on: no scrolling, no clicking through chapters, no names or
personal cards. Everything
is procedural — no images, videos or model files are loaded at runtime; the only media
asset is one looping piano track for the background music. Three.js, the two variable
fonts and the app are bundled by Vite into a fully static site, so it can be hosted
anywhere (the included blueprint is for Render's free static tier).

## The film

| Time | Act | World | What happens |
|------|-----|-------|--------------|
| 0:00 | The Heart | `HeartScene` | 5,736 spider lilies on a curved hill fold into a beating heart; the camera sweeps low, orbits closer, surges in on a macro push and pulls back as embers and pulse rings ripple out. |
| 0:32 | The Garden | `GardenScene` | A low glide down a flower-lined path, a fast dash through the blossoms, then a crane up and aerial arc over the field under crossing moonbeams and wind-blown petals. |
| 1:00 | The Meadow | `GardenScene` | The camera descends back onto the path and cranes out through the open meadow, flowers swaying on both sides. |
| 1:24 | The Blue Flower | `BlueFlowerScene` | A single blue flower rises from still water on PBR lily pads; the camera circles it low, pushes into the petals as they unfurl, then dives under the surface — a long underwater pass around the mirrored bloom, Snell window overhead, god rays, bubbles and glowing fish — before bursting out into a wide reveal. |
| 2:14 | The Lanterns | `LakeScene` | A low skim across a moonlit lake past lanterns, lotus buds and lily pads, then a rise and high sweep as a heart drawn in six stars hangs in the sky. |
| 3:20 | Midnight | `LakeScene` | The camera sways and cranes up, then pulls back wide as fireworks bloom over the lake. Tap the night sky to set off your own. |
| 4:30 | The Wish | `LakeScene` | A wide finale hold, a full salvo and the closing wish. |
| 5:00 | Closing card | `LakeScene` | "Happy New Year, you wonderful people." with **Watch again** and **Share this film**. |

Between the scenes the worlds lap-dissolve into each other while a piano cover of
*Snowman* plays as background music — looped gaplessly from the first bar when it ends,
with soft synthesised firework thumps on top — and eleven sparse lines arrive one at a
time, embedded in the landscape rather than sitting in boxes.

### Before the film starts

The cover is a poster over the living heart scene. **Click or tap anywhere on it** (or
press Enter / Space) and the page asks the browser for fullscreen and, where supported,
locks the screen orientation to landscape. On a phone still held upright, a quiet
"Turn your phone sideways" gate holds the film paused until the device is rotated —
there is a "Play in portrait anyway" escape hatch. Desktop browsers are unaffected.
A big **3 · 2 · 1** countdown (three seconds, one digit per second) holds the picture
at 0:00 before playback rolls; it pauses while the rotate gate is open and replays
before a rewatch. The music is **on by default** and starts as the countdown ends —
there is no sound on/off button.

### While it plays

- **Auto-hiding chrome** — the brand at top left and a small fullscreen chip at top
  right, play/pause, a draggable progress track and the time at the bottom. They
  fade away after a few idle seconds and return on any mouse or key activity; the
  cursor hides with them.
- **Tap to toggle** — a tap or click on the picture hides the chrome when it is up
  and brings it back when it is hidden (touch has no hover wake, so this is the
  way to summon it on a phone).
- **Transport** — click or drag the track to seek, the round button to pause/resume.
- **Fireworks** — in *Midnight* and *The Wish*, tapping or clicking the night sky
  launches an extra firework from that spot (a tap also toggles the chrome).
- **End card** — replay from 0:00 or share (native share sheet on mobile, clipboard on
  desktop, with a toast confirmation).

### Keyboard shortcuts

| Key | Action |
|-----|--------|
| Enter / Space (on the cover) | Begin the film in fullscreen landscape |
| Space | Pause / resume (when the track is not focused) |
| ← / → | Skip 5 seconds back / forward |
| Home / End (track focused) | Jump to the start / end |
| M | Mute / unmute (the only sound control) |
| F | Enter / exit fullscreen |
| Esc (on the rotate gate) | Continue in portrait |

## Personalise it

Open **`src/content.js`** — it is the single place for every word and time in the film.

- **Years** — `film.previousYear` and `film.year` (cover, footer and closing card).
- **Length** — `film.duration` (seconds). The total is shown on the cover and transport.
- **Worlds** — `film.worlds`: each world's `start`, `end` and dissolve lengths
  (`fadeIn` / `fadeOut`). Its local progress `u` (0 → 1) runs from `start` to `end`, so a
  longer range is a slower camera move.
- **Acts** — `film.acts`: chapter beats used by the no-WebGL fallback (and by each
  scene's pacing); the background music is one continuous looping track.
- **Lines** — `film.cues`: each has `at`, `until`, `pos`, `size`, `tone` and `html`.
  Every `.ln` inside `html` is one line; a larger `--d` delay (e.g. `--d:800ms`) makes
  the lines arrive one after another. Available `pos` values: `left`, `right`, `sky`,
  `highleft`, `low`, `lowleft`, `cap-right`; `size`: `xl`, `lg`, `md`, `cap`; `tone`:
  `rose`, `cream`, `blue`, `gold`, `mint`, `amber` (see `src/style.css`).

The lake's internal beats are tied to its local progress, so if you change `worlds`,
update the note at the top of `src/content.js`: fireworks begin when the lake's
`u > 0.40` and the finale salvo when `u > 0.82`.

Colours and typography live in the CSS custom properties at the top of `src/style.css`.

## Run locally

Requires Node 22+ (`.node-version` is set for Render).

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build into ./dist
npm run preview    # serve the production build locally
```

## Test it

`npm test` runs `scripts/smoke.mjs`, which serves `./dist`, opens it in headless
Microsoft Edge through `playwright-core` and checks:

- boot and WebGL setup, with zero console errors;
- the cover click asks for fullscreen and a landscape orientation lock, shows the
  3 · 2 · 1 countdown while the clock holds at 0:00, then starts the film;
- the clock runs, auto-hiding chrome fades out and returns, tapping the picture
  toggles the chrome, pause/resume, scrubbing by dragging the track, arrow/space
  keyboard control, no on-screen sound button (default-on, M mutes) and fullscreen;
- all eleven lines at chosen film times across desktop (1440 × 900): every line is fully
  visible, inside the viewport, with no other line showing and no horizontal overflow;
- tapping the sky sets off extra fireworks, the closing card opens at 5:00 with its
  buttons in frame, share shows its toast and **Watch again** counts 3 · 2 · 1 and
  restarts the film;
- a phone pass (390 × 844): the fullscreen/landscape request, the rotate gate pausing
  the film, "Play in portrait anyway", portrait-safe framing, then rotating to
  844 × 390 landscape for framing and the closing card;
- a second browser launched with WebGL disabled: the no-WebGL fallback clock, tinted
  per-act skies and the same lines.

Screenshots and logs are written to `scripts/out/` (git-ignored). Useful environment
variables: `EDGE_PATH` (browser executable), `GL=swiftshader|d3d11` (force a WebGL
backend), `SKIP_MOBILE=1` (skip the phone pass), `SKIP_FALLBACK=1` (skip the no-WebGL
pass). It needs Microsoft Edge installed, or set `EDGE_PATH` to another Chromium browser.

For debugging, the page exposes a small `window.__bloom` handle (`stage`, `film`,
`audio`, `seek(t)`, `state()`), which the smoke test uses to jump around the film.

## Deploy on Render

The repository contains a Render Blueprint (`render.yaml`) describing one static site.

1. Push this repository to GitHub (branch `main`).
2. In [Render](https://dashboard.render.com/): **New → Blueprint**.
3. Pick this repository and click **Apply**. Render creates the static site
   `bloom-new-year`:
   - runtime: static
   - build command: `npm ci && npm run build`
   - publish directory: `./dist`
   - Node version: from `.node-version` (22)
4. Wait for the first build, then open the `onrender.com` URL. Every push to `main`
   redeploys automatically.

Prefer to set it up by hand? Choose **New → Static Site**, connect the repository and
use the same build command and publish directory.

The blueprint also sets long-lived caching for hashed files under `/assets/*` and a
single-page rewrite to `index.html`.

## How it is built

- **Vite + vanilla ES modules + Three.js (WebGL2)** — no UI framework, no runtime assets.
- **Time as a timeline** — `Stage` is a film clock (`intro → film → ended`). It feeds
  each of the four scenes a local 0–1 progress and a weight computed from the world's
  `start`, `end`, `fadeIn` and `fadeOut`, so the worlds cross-dissolve like one long
  take. Pausing sets `dt = 0`, which freezes every world and even the fireworks in
  mid-air; seeking snaps each scene's smoothing to its target and restarts the lake's
  fireworks cleanly.
- **Cinematic cameras** — every scene drives its camera from Hermite keyframe tracks
  (azimuth, radius, height, target, field of view and roll) keyed to local progress,
  plus a slow idle drift and gentle pointer parallax. Every world has multiple camera
  beats with speed-ups, slowdowns and vertical moves: the heart sweeps, surges in and
  pulls back; the garden glides, dashes, cranes up and arcs overhead; the blue flower
  orbits, macro-pushes, dives under the water and bursts back out; the lake skims the
  surface, rises, sweeps high, sways and pulls back for the fireworks and finale.
- **Procedural visuals** — lilies, grass, lanterns, the moon, water, star fields and
  fireworks are generated at boot with seeded noise so the look is stable from visit to
  visit. Fireworks are rendered with additive point sprites and their own light flash.
- **Materials & lighting** — a procedural HDRI-style night environment is baked once
  into a PMREM map for PBR (image-based) lighting; lily pads and lotus buds are
  instanced `MeshStandardMaterial` meshes with procedural albedo, normal and roughness
  maps, lit by a shadow-casting moon light (PCF soft shadows) and a hemisphere fill.
  Additive crossed quads add volumetric moonbeams and underwater god rays, while a
  curved backdrop, Snell-window surface shader and bubble/ember/petal particle fields
  add atmosphere to each world.
- **Post-processing** — the frame is snapshotted after the worlds render and passed
  through a lightweight bloom pipeline (threshold bright-pass, separable blur at half
  and quarter resolution) followed by a filmic grade: per-world colour mood (tint,
  lift, exposure, saturation, contrast), highlight roll-off, lens vignette, subtle
  chromatic aberration and animated grain. Moods cross-blend with the scene weights,
  so the look shifts seamlessly through each dissolve.
- **Embedded lines** — the sparse lines are plain DOM text (`.ln` spans) positioned in
  text-safe areas of each world. They are animated frame-by-frame from the film clock:
  a smoothstep fade/slide with stagger, a gentle upward drift and a soft exit, styled
  with tone-coloured gradient italics, deep shadows and no boxes or cards.
- **Performance** — one canvas, one animation loop and only the worlds on screen at a
  given film time are updated. Rendering resolution adapts automatically: if the frame
  rate stays low the pixel ratio steps down quietly. Rendering pauses while the tab is
  hidden.
- **Accessibility & fallbacks** — semantic headings and buttons, an ARIA slider for the
  progress track, keyboard control, visible focus rings and `prefers-reduced-motion`
  handling for decorative loops. If WebGL2 is unavailable, a matching fallback clock
  plays the same script over per-act tinted skies. Screen-reader labels describe the
  controls and the closing card; without JavaScript a `<noscript>` notice explains that
  the film needs it.
- **Audio is on by default** — the background music is a piano cover of *Snowman*
  (`public/audio/snowman-piano.mp3`, ~6.6 MB). It is fetched and decoded while the cover
  and the 3 · 2 · 1 countdown are on screen, then played through the Web Audio API as an
  `AudioBufferSourceNode` with `loop = true`, so when the last note ends the track
  restarts from the top with no gap. Gentle fade-ins keep the entrances smooth, soft
  synthesised firework thumps are layered on top, **M** mutes/unmutes instantly, and
  **Watch again** restarts the music from the beginning. Leaving the tab (switching
  tabs, minimising, locking the phone or moving to another app) suspends the audio
  context so the music stops completely in the background, and picks up where it left
  off when the tab is visible again. Browsers only allow sound after a gesture, so
  playback begins when the cover is clicked and the countdown ends.
- **Social preview card** — `index.html` carries Open Graph and Twitter Card tags plus a
  canonical URL pointing at `https://new-year-w9xh.onrender.com/`, with a 1200 × 630
  card image (`public/og-card.jpg`) showing the glowing red spider-lily heart beside the
  title, so links shared to WhatsApp, Telegram, X, Discord, iMessage and similar show a
  rich preview. Update the URL in those tags if the site moves to another host.

```
index.html            static shell (canvas, wash, grain, lines, chrome, cover, rotate gate, end card, boot, toast)
src/main.js           film wiring: line animation, transport, fullscreen/landscape, rotate gate, fireworks, share/replay, fallback clock
src/content.js        the script — timing, worlds, acts, lines; personalise here
src/style.css         design system, line positions, chrome, cover, rotate gate, end card, responsive and reduced-motion rules
src/core/Stage.js     renderer, film clock, scene state and cross-dissolves, adaptive DPR
src/core/postfx.js    bloom + per-world colour grading, vignette, aberration, grain
src/core/pbr.js       procedural night environment map, PBR pad / bud textures and meshes
src/core/utils.js     math helpers, seeded RNG, noise, Hermite camera tracks
src/core/gfx.js       procedural textures, sky, points / glow / petal primitives
src/core/audio.js     looping piano soundtrack (gapless AudioBuffer loop) + firework bursts
public/audio/         snowman-piano.mp3 — the background music track
public/og-card.jpg    social preview image (red heart card)
src/scenes/HeartScene.js       the 5,736-lily heart
src/scenes/GardenScene.js      garden path + meadow
src/scenes/BlueFlowerScene.js  blue flower and its reflection
src/scenes/LakeScene.js        lake, lanterns, constellation, fireworks and moon
scripts/smoke.mjs     headless browser walkthrough + screenshots
render.yaml           Render static-site blueprint
```

`flower_heart.py` is the original Python/Tkinter desktop animation that inspired this
film. It is kept untouched for reference; the web version does not use it.

## Notes

- Tested in Chromium-based browsers (Edge/Chrome) on desktop and mobile viewports. The
  scenes need WebGL2, which current Safari, Firefox, Chrome and Edge all provide; without
  it the tinted-sky fallback plays the same film.
- Fullscreen and orientation lock are best-effort: desktop browsers may decline the
  orientation lock, iOS Safari does not support it, and the rotate gate covers phones
  that remain upright. Some browsers ignore orientation lock outside installed / native
  fullscreen — the film still plays correctly either way.
- Share uses the native share sheet on phones/tablets and copies the link to the
  clipboard on desktop.
- With sound on, the film runs for 5:00 from the first frame to the closing card.
