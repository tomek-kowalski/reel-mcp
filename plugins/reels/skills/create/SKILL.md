---
name: create
description: Complete workflow for producing a Facebook/Instagram Reel as a real MP4 — from a marketing goal to a rendered, validated vertical video with cover, subtitles and descriptions. Use when the user asks to create, make, produce or generate a reel, short vertical video, Instagram/Facebook video or product demo video, even without naming this skill.
argument-hint: "[what the reel should show, language, length, brand]"
allowed-tools: Bash(node:*), Read, Write, Edit, Glob, Grep
---

# Create a Reel (end-to-end)

The engine is a CLI. Run every command as:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/reels.mjs" --data-dir "${CLAUDE_PLUGIN_DATA}" <command> ...
```

Below, `reels <command>` stands for that line. Add `--json` when you need to parse output.
Projects are created in `./reels-projects/<id>/` of the user's working directory (override with
`REELS_PROJECTS_DIR`). Never write into the plugin directory.

## Hard rules

- Produce a real MP4 with `reels render`. A storyboard, script or HTML is not a finished result.
- Never invent product features, prices, statistics, testimonials or claims. Every claim must come
  from material the user supplied, the inspected website/app, or the brand profile's `facts`
  (each has a source). Record sources in `meta.sources` and `storyboard.json` `claims`.
- `testimonial` and `statistics` scenes need a `provenance`; use them only with supplied data.
- Record genuine interactions. Never submit orders, pay, publish, send forms or delete anything
  (the recorder blocks mutating requests and risky clicks; do not override that for such actions).
- No copyrighted music unless the user supplies it with a licence (`audio.music.license`).
  No voice-over unless the user supplies recordings or has configured a TTS provider.
- Never publish. Rendering ends with `output/publish-manifest.json` (approval pending).
- Report only what commands actually produced. Do not claim a render or validation succeeded
  unless the command output says so.

## Workflow

1. **Interpret the goal**: objective, audience, platform(s), language(s), length (default
   15–30 s), brand, available assets, whether to record a site/app. If the user asked for fully
   automatic creation, do not stop for confirmations; otherwise confirm the concept once.
2. **Environment**: run `reels doctor`. If anything required fails, run `reels setup`
   (add `--with-browsers` when recording is needed and the user agrees to download Chromium).
3. **Inspect the material**: read supplied files; open the website/app (WebFetch for public
   pages, or read the local project's source) to learn real features, texts and selectors.
4. **Brand**: `reels brand list`; use the requested profile or the selected one
   (`reels brand show <id>`). See the `brand` skill to create one.
5. **Concept + storyboard**: follow the `storyboard` skill. Write `storyboard.json` and validate
   with `reels storyboard <project>`.
6. **Project**: `reels init <id> --template <t> --lang <l> [--languages pl,en,de] --brand <b>`
   (`reels templates` lists templates), then edit `project.json`: fill every text, choose scene
   types and animations (vary them — avoid identical slideshow scenes), add `recordings`, captions
   and `social` copy for every language and platform. Schema reference:
   `${CLAUDE_PLUGIN_ROOT}/documentation/project-schema.md`.
7. **Record** (if applicable): follow the `record` skill, then `reels record <project>`.
8. **Validate the config**: `reels validate-config <project>`; fix every error.
9. **Preview**: `reels stills <project>` (PNG per scene) and look at the images with Read; or
   `reels draft <project>` for a quick low-resolution MP4. Offer `reels preview <project>`
   (Remotion Studio, run in the background) when the user wants to scrub the timeline.
10. **Revise** on request with the `revise` skill. Keep recordings and assets that do not change.
11. **Render**: `reels render <project> --lang all` (or the requested languages).
12. **Validate the output**: the render validates automatically; read `output/validation.json`
    and open the contact sheet `previews/frames/<lang>/contact-sheet.png` and a few frames with
    Read to check visual quality yourself (legibility, cropping, empty frames, wrong language).
13. **Deliver**: list the MP4, cover, subtitles, descriptions, validation status, warnings and
    anything not verified. Publishing happens elsewhere, only after the user approves.

## Example

"Create a 25-second Polish Instagram Reel presenting my 3D furniture configurator. Record actual
interactions with the application, use my brand profile and render the final video."

→ doctor → inspect the configurator (URL or local dev server) → storyboard (hook, recorded demo
with zooms on material/size changes, 3 real features, CTA from brand `ctas.pl`) → init with
`--lang pl --template product-demo` → recordings with `orbit`, `click`, `drag` actions and
`readiness.webgl: true` → record → validate-config → stills → render → read validation and
contact sheet → report.
