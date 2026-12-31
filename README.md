# Bloom — a New Year letter in seven chapters

An interactive, scroll-driven New Year 2027 greeting for the friends who made 2026
worth remembering. Seven chapters, four hand-built WebGL worlds, one long cinematic
camera move through the whole night — from a beating heart of spider lilies, through
a moonlit garden and a single blue flower, out onto a lake of floating lanterns,
midnight fireworks and a finale wish.

Everything is procedural: no images, videos or model files are loaded at runtime.
Three.js, the two variable fonts and the app are bundled by Vite into a fully static
site, so it can be hosted anywhere (the included blueprint is for Render's free
static tier).

## The story

| # | Chapter | World | What happens |
|---|---------|-------|--------------|
| 01 | The Heart | `HeartScene` | 5,736 spider lilies on a curved hill fold into a slowly beating heart, while the camera cranes and orbits around it. |
| 02 | The Garden | `GardenScene` | The camera glides down a flower-lined path through a field of lilies, buds and fireflies. |
| 03 | The Keepsakes | `GardenScene` | The dolly continues through the meadow while four glass cards list the small memories the year was made of. |
| 04 | The Blue Flower | `BlueFlowerScene` | A single blue flower rises from still water. The camera circles it low, its reflection breaking across the ripples. |
| 05 | The Lanterns | `LakeScene` | The camera trucks across a moonlit lake; lanterns drift on the water and a heart drawn in six stars and stardust hangs in the sky. Hover or tap a friend's card to light their lantern and star. |
| 06 | Midnight | `LakeScene` | The camera cranes up and pulls back as fireworks bloom over the lake. Tap or click anywhere to set off your own. |
| 07 | The Wish | `LakeScene` | A wide finale shot with a full salvo, the closing wish, a share button and a replay button. |

Above the worlds: an intro "letter cover", a scroll progress bar, a chapter rail for
jumping between chapters, optional generative ambient sound (Web Audio, no audio
files), share and replay buttons.

## Personalise it

Open **`src/content.js`** — it is the single place for every word on the site.

- **Sign the letter** — set `from: 'Your Name'` in `config` (renders "With love, Your Name." at the end).
- **Address it to someone** — set `to: 'Their Name'` in `config` (renders "Dear Their Name," on the intro).
- **Friends** — edit the six entries in `config.friends`. Each has an optional `name`, a
  `title` and a `note`. The same six entries light the six lanterns and the six stars of
  the constellation in The Lanterns, so the count, names and notes always match.
- **Keepsakes** — edit `config.keepsakes` (icon: `spark`, `moon`, `laugh` or `road`).
- **Chapters** — headings, leads, tags, quotes, toasts and the year numbers live in
  `chapters` below `config`. `height` is each chapter's scroll length in `vh`.
- **Colours / type** — CSS custom properties at the top of `src/style.css`.

You can also personalise a single shared link without touching the code:

```
https://your-site.onrender.com/?from=Alex&to=Sam
```

`from` and `to` are trimmed, stripped of angle brackets/braces and capped at 40 characters.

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
- every chapter's copy fades in, stays inside the viewport and never overflows horizontally;
- chapter rail navigation, scroll count and progress;
- the friends cards and their hover state, the fireworks tap, sound toggle, share toast and replay button;
- a second pass on a phone-sized viewport (390 × 844).

Screenshots and logs are written to `scripts/out/` (git-ignored). Useful environment
variables: `EDGE_PATH` (browser executable), `GL=swiftshader|d3d11` (force a WebGL
backend), `SKIP_MOBILE=1` (skip the phone pass). It needs Microsoft Edge installed,
or set `EDGE_PATH` to another Chromium browser.

## Deploy on Render

The repository contains a Render Blueprint (`render.yaml`) describing one static site.

1. Push this repository to GitHub (branch `main`).
2. In [Render](https://dashboard.render.com/): **New → Blueprint**.
3. Pick this repository and click **Apply**. Render creates the static site
   `bloom-new-year`:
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
- **Scroll as a timeline** — the page is a tall story; a fixed canvas renders underneath
  it. Each of the four scenes owns a scroll range and gets a cross-faded `u` (0–1) and
  weight, with a second-order damped scroll value so fast flicks still feel smooth.
- **Cinematic cameras** — every scene drives its camera from Hermite keyframe tracks
  (position, target, field of view and roll) keyed to local progress, plus a slow idle
  drift and gentle pointer parallax. The camera never sits still: it orbits the heart,
  dollies down the garden path, circles the blue flower, trucks across the lake, cranes
  up for the fireworks and settles on the wide finale.
- **Procedural visuals** — lilies, grass, lanterns, the moon, water, star fields and
  fireworks are generated at boot with seeded noise so the look is stable from visit to
  visit. Fireworks are rendered with additive point sprites and their own light flash.
- **Performance** — one canvas, one animation loop and only the scenes inside the active
  window are updated. Rendering resolution adapts automatically: if the frame rate stays
  low the pixel ratio steps down quietly. Rendering pauses while the tab is hidden.
- **Accessibility & fallbacks** — semantic headings and buttons, keyboard-operable rail,
  visible focus rings, `prefers-reduced-motion` (damping and drift removed, reveals kept
  simple), and a static letter fallback with per-chapter tinted skies if WebGL2 is not
  available. All copy is plain DOM text, so it stays selectable and readable to screen
  readers. Without JavaScript the intro simply stays on screen and the chapter text
  remains in the document.
- **Audio is opt-in** — the "Sound on" switch starts a small Web Audio score (pads,
  plucks, chimes, firework bursts). It only starts after a click, as browsers require,
  and can be muted at any time.

```
index.html            static shell (canvas, wash, grain, story, intro, boot, toast)
src/main.js           copy builders, scroll-linked DOM choreography, UI wiring
src/content.js        every word and friend — personalise here
src/style.css         design system, layouts, responsive and reduced-motion rules
src/core/Stage.js     renderer, scroll smoothing, scene ranges and cross-fades, adaptive DPR
src/core/utils.js     math helpers, seeded RNG, noise, Hermite camera tracks
src/core/gfx.js       procedural textures, sky, points / glow / petal primitives
src/core/audio.js     generative ambient score
src/scenes/HeartScene.js       the 5,736-lily heart
src/scenes/GardenScene.js      garden path + meadow of keepsakes
src/scenes/BlueFlowerScene.js  blue flower and its reflection
src/scenes/LakeScene.js        lake, lanterns, constellation, fireworks and moon
scripts/smoke.mjs     headless browser walkthrough + screenshots
render.yaml           Render static-site blueprint
```

`flower_heart.py` is the original Python/Tkinter desktop animation that inspired this
site. It is kept untouched for reference; the web version does not use it.

## Notes

- Tested in Chromium-based browsers (Edge/Chrome) on desktop and mobile viewports. The
  scenes need WebGL2, which current Safari, Firefox, Chrome and Edge all provide.
- Share uses the native share sheet on phones/tablets and copies the link to the
  clipboard on desktop.
- The site is designed to be read slowly; it takes roughly four minutes with sound on.
