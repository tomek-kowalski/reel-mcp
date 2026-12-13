# Reels for Claude

This repository contains two ways to create real Facebook and Instagram Reels (MP4) with Claude:

| For | What | Where |
|---|---|---|
| **Everyone (no technical knowledge)** | **Windows installer** for Claude Desktop: run it, click “Install”, describe the reel, pick photos and videos, click “Save video”. | [desktop/README.md](desktop/README.md) · [Download Claude-Reels-Setup-x64.exe](https://github.com/tomek-kowalski/reel-mcp/releases/latest/download/Claude-Reels-Setup-x64.exe) |
| Developers and power users | Claude Code plugin `reels` with full control (recordings, brand files, CLI) | below |

> **Polski:** Chcesz po prostu zrobić rolkę? Pobierz [Claude-Reels-Setup-x64.exe](https://github.com/tomek-kowalski/reel-mcp/releases/latest/download/Claude-Reels-Setup-x64.exe), uruchom i kliknij „Zainstaluj”. Instrukcja: [desktop/README.md](desktop/README.md).

---

## Claude Code plugin: reels

`reels` turns a request like *"Create a 25-second Polish Instagram Reel presenting my 3D furniture
configurator, record real interactions, use my brand and render it"* into a **real MP4**:
1080×1920, H.264, yuv420p, AAC, fast start. Each render also produces a cover image, SRT subtitles,
Instagram/Facebook descriptions, technical metadata and a machine-readable validation report.

- **Remotion** (React) renders the video frame by frame from a structured, versioned `project.json`.
- **Playwright** records genuine interactions with websites and apps, including localhost and
  WebGL/Three.js configurators, with safeguards against orders, payments and publishing.
- **FFmpeg/FFprobe** handle encoding, analysis and validation. Remotion ships both, so no
  separate install is needed.
- **Zod** schemas, migrations, brand profiles, multilingual variants (pl/en/de and more), captions,
  audio mixing and an optional TTS interface.
- Works on Windows (PowerShell), macOS and Linux. No Docker, cloud services or paid APIs.

The repository is a Claude Code plugin marketplace (`foreachurl-reel-mcp-plugins`) that contains
one plugin, `reels`.

## Installation

In Claude Code:

```
/plugin marketplace add tomek-kowalski/reel-mcp
/plugin install reels@foreachurl-reel-mcp-plugins
```

From a shell:

```bash
claude plugin marketplace add tomek-kowalski/reel-mcp
claude plugin install reels@foreachurl-reel-mcp-plugins
```

Then, inside Claude Code, ask it to set up the engine, or run `/reels:create`. The first run:

1. copies the engine into the plugin data directory (`~/.claude/plugins/data/…`, never into the
   read-only plugin folder) and runs `npm ci --omit=dev` there using the committed lockfile;
2. downloads Chrome Headless Shell for rendering (Remotion's `ensureBrowser`);
3. optionally installs Playwright Chromium for recording (`setup --with-browsers`; it asks
   first). You can use an installed Chrome or Edge instead (`"channel": "chrome"`).

Installing a Claude Code plugin does **not** install npm dependencies. The launcher
(`plugins/reels/scripts/reels.mjs`) does that, keyed by content hashes, so nothing is
reinstalled unless the plugin changed. It runs no remote shell scripts.

### Requirements

| Requirement | Version | Notes |
|---|---|---|
| Node.js | ≥ 22.18 (24 LTS recommended) | runs the TypeScript engine with built-in type stripping |
| npm | bundled with Node | dependency installation |
| Disk | ~700 MB | node_modules, Chrome Headless Shell, Playwright Chromium |
| FFmpeg/FFprobe | optional | Remotion's bundled build is used if none is on PATH (`REELS_FFMPEG`/`REELS_FFPROBE` override) |

Check everything with `/reels:validate` or by asking Claude to run `reels doctor`.

### Updating

```
/plugin marketplace update foreachurl-reel-mcp-plugins
/plugin update reels@foreachurl-reel-mcp-plugins
```

Projects (`./reels-projects/`), brand profiles (`~/.reels/brands`, `./.reels/brands`) and
preferences live outside the plugin, so updates never touch them. The next command after an
update installs the new engine version once and keeps the previous one.

## Skills

| Skill | What it does |
|---|---|
| `/reels:create` | Complete workflow: goal → material → brand → storyboard → recording → config → preview → render → validation → descriptions |
| `/reels:storyboard` | Concept, script and `storyboard.json` with sourced claims |
| `/reels:record` | Playwright recording of websites and apps (localhost, React/Next.js, WordPress/WooCommerce, Three.js/R3F) |
| `/reels:preview` | Stills, contact sheets, draft MP4s, single scenes, Remotion Studio |
| `/reels:render` | Final MP4 per language, plus cover, SRT, descriptions, metadata, validation, publish manifest |
| `/reels:validate` | Config and output validation, plus visual frame inspection |
| `/reels:brand` | Create, list, select, edit and validate brand profiles |
| `/reels:revise` | Natural-language changes applied as structured, reversible edits |

The skills' descriptions also trigger on plain requests ("make a reel…", "record my configurator…",
"shorten the intro…"), so you rarely need to type them. Two agents are included:
`reels-director` (storyboards) and `reels-qa` (frame-by-frame review).

## Usage examples

- *"Create a 25-second Polish Instagram Reel presenting my 3D furniture configurator at
  http://localhost:5173. Record actual interactions, use my brand profile and render the final video."*
- *"Make English and German versions of the same reel."*
- *"Make the introduction shorter and the animations more dynamic."*
- *"Replace the background with our dark gradient and change the call to action to 'Umów konsultację'."*
- *"Create a 15-second version."*
- *"Validate reels-projects/configurator/output/reel-pl.mp4 and show me the frames."*

## Your first Reel (what happens)

```
reels-projects/configurator/
├── project.json        structured video configuration (validated, versioned)
├── storyboard.json     concept, script, claims with sources
├── assets/             your images, logos, music, voice-over
├── recordings/         configurator.mp4 + timeline (clicks/pointer) + meta
├── compositions/       optional custom React scenes
├── previews/           stills, drafts, frames, contact sheets
└── output/
    ├── reel.mp4  (reel-pl.mp4, reel-en.mp4 … for several languages)
    ├── cover.png
    ├── subtitles.srt
    ├── instagram.txt
    ├── facebook.txt
    ├── metadata.json
    ├── validation.json
    └── publish-manifest.json
```

Claude drives the engine CLI; you can run it yourself too:

```bash
node plugins/reels/scripts/reels.mjs init configurator --template product-demo --lang pl --brand foreachurl
node plugins/reels/scripts/reels.mjs record configurator
node plugins/reels/scripts/reels.mjs validate-config configurator
node plugins/reels/scripts/reels.mjs stills configurator
node plugins/reels/scripts/reels.mjs render configurator --lang all
```

`reels help` lists every command (`info`, `revise`, `undo`, `draft`, `preview`, `validate`,
`audio analyze|normalize`, `tts`, `brand …`, `doctor`, `paths`, `templates`).

## Recording websites, localhost apps and 3D configurators

Recordings are declared in `project.json` (see
[documentation/recording.md](plugins/reels/documentation/recording.md)):

```json
{ "id": "configurator", "url": "http://localhost:5173",
  "readiness": { "webgl": true, "expression": "window.__APP_READY__ === true" },
  "actions": [
    { "action": "orbit", "selector": "canvas", "degrees": 90, "durationMs": 1800 },
    { "action": "click", "target": { "selector": "[data-material=oak]" } },
    { "action": "drag", "from": { "selector": "#width" }, "to": { "dx": 120, "dy": 0 } },
    { "action": "click", "target": { "selector": "text=Open door" } } ] }
```

- **Localhost** works directly; the browser runs on your machine, so no tunnel is needed.
- **Readiness** is detected, not slept: network idle, fonts, images, DOM quiet, your own
  selector/expression, and for WebGL the app's own context plus a rendered, visually stable
  canvas. The video starts when the app is ready.
- **3D**: `orbit` (rotate by dragging), `wheel` (zoom), `drag` (dimension sliders), `click`
  (materials, doors, drawers, modules), all with eased, wall-clock-timed pointer motion and a
  visible cursor. Clicks are written to a timeline and highlighted in the video.
- **Safety**: mutating requests are aborted, checkout/payment endpoints are denied, and clicks on
  buy/pay/order/send/publish/delete (EN/PL/DE) are refused.

## Brand management

Profiles are folders with `brand.json`: logo variants, colours, fonts, backgrounds, animation
energy, tone, CTAs per language, social handles, hashtags, intro/outro and **facts with sources**.
They live at project level (`.reels/brands`) or user level (`~/.reels/brands`). Two examples are
bundled: `foreachurl` (built from https://foreachurl.app's public stylesheet) and `demo-studio`
(fictional). The renderer contains no brand values. See
[documentation/brand-profiles.md](plugins/reels/documentation/brand-profiles.md).

## Multilingual videos

Every text can be `"…"` or `{ "pl": "…", "en": "…", "de": "…" }`. Set
`"languages": ["pl", "en", "de"]` and one project renders `reel-pl.mp4`, `reel-en.mp4` and
`reel-de.mp4` from the same recordings and assets, each with its own subtitles, descriptions
and CTA. Validation reports missing translations. Text is measured with the real fonts in the
browser and shrunk to fit, so longer German or Polish lines don't overflow. Words that can't fit
even at the minimum size are reported before rendering.

## Previewing

`reels stills` (PNG per scene), `reels draft` (half-resolution MP4 plus contact sheet),
`reels stills --scene demo`, `reels preview` (Remotion Studio with timeline and scrubbing on
http://localhost:3123).

## Rendering

`reels render <project> [--lang pl|all] [--quality draft|standard|high]` produces H.264 at
CRF 18 (high), yuv420p BT.709, AAC 48 kHz when audio exists, and `+faststart`. Animations are
frame-based (`useCurrentFrame`, `spring`, `interpolate`); no CSS animations or timers. 16 scene
types (hook, title, product intro/demo, website demo, features, before/after, problem/solution,
comparison, gallery, split screen, testimonial, statistics, logo reveal, CTA, outro, custom) and
animation primitives (fade, slide, scale, zoom, pan, reveal, stagger, mask, typewriter, parallax,
spring movement, counters, text highlight, cursor highlight) are composable. Claude can add custom
React scenes per project (`compositions/index.tsx`).

## Validation

`validation.json` separates errors, warnings and recommendations. It covers file existence and
integrity (MP4 box structure plus a full decode), resolution, 9:16 with square pixels, duration,
frame rate, H.264, yuv420p, AAC, fast start, black frames, audio clipping and loudness,
missing assets, scene timing and transition overlap, text overflow, safe-zone violations and
caption position. Layout is measured in the real browser during rendering. A required check that
didn't run makes the status `incomplete`, never `passed`. Eight representative frames and a
contact sheet are extracted for visual review.

Platform values (safe zones 14 % top / 35 % bottom / 6 % sides, durations, encoding) are kept in
[`config/platforms.json`](plugins/reels/config/platforms.json) with sources and a verification
date. They are recommendations from Meta's published guidance, not guarantees.

## Publishing

The plugin never publishes. `output/publish-manifest.json` hands the video, cover, descriptions and
validation status to a separate publishing tool (for example an existing Meta MCP server), where
a person must approve. See
[documentation/publishing-integration.md](plugins/reels/documentation/publishing-integration.md).

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Node.js 22.18+ is required` | Install the current Node LTS. |
| `npm ci failed` on first run | Check network/proxy (`npm config get registry`), then ask Claude to run `reels setup` again. |
| `Could not prepare the rendering browser` | Allow downloads from Google storage or set `REMOTION_BROWSER_EXECUTABLE` to a Chrome binary. |
| `Could not start Chromium` while recording | `reels setup --with-browsers`, or add `"channel": "chrome"` / `"msedge"` to the recording. On Linux CI: `npx playwright install --with-deps chromium`. |
| WebGL canvas stays blank | Keep the default SwiftShader flags; on GPU machines try `"browserArgs": ["--use-angle=d3d11"]` (Windows) or `"--use-gl=egl"` (Linux). |
| `Refusing to click …` | Intended: the target looks like an order/payment/publish action. Choose a different interaction. |
| Text overflow / safe-zone warnings | Shorten the text, lower `typography.scale`, or change the scene layout. |
| Studio port busy | `reels preview <project> --port 3200`. |
| Where are files? | `reels paths`. |

## Licensing

- This repository's code is MIT licensed (see [LICENSE](LICENSE)).
- **Remotion is not MIT.** As of 2026-12-12, https://www.remotion.dev/license states that Remotion
  is free for individuals and for companies of up to 3 people, including commercial use. Larger
  companies need a Company License (self-serve "Creators" seats, "Automators" usage-based
  pricing per render, or Enterprise). Check your eligibility before using this plugin
  commercially in a larger organization.
- Playwright (Apache-2.0), React (MIT), Zod (MIT). FFmpeg is LGPL/GPL depending on the build;
  Remotion's bundled build is distributed by Remotion.
- Media you use (music, images, fonts, footage) must be licensed by you. The plugin downloads none.

## Plugin development

```bash
git clone https://github.com/tomek-kowalski/reel-mcp && cd reel-mcp
npm run setup                     # root dev tools + plugin dependencies
node plugins/reels/scripts/reels.mjs setup --with-browsers
npm run check                     # typecheck, lint, manifests, unit tests
npm run test:integration          # real renders (needs Chrome Headless Shell)
npm run test:e2e                  # demo app → recording → render → validation
npm run build                     # bundle the Remotion compositions
claude --plugin-dir plugins/reels # try the plugin locally
```

Architecture and conventions: [CLAUDE.md](CLAUDE.md) and
[documentation/architecture.md](plugins/reels/documentation/architecture.md). The demo app used
by tests is in `examples/demo-configurator` (`node examples/demo-configurator/server.mjs`), and an
example project is in `examples/demo-configurator-reel`.
