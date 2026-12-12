---
name: render
description: Render the final Reel MP4 (1080×1920, H.264, AAC, yuv420p, fast start) with cover image, SRT subtitles, Instagram/Facebook descriptions, metadata and a validation report, for one or all language variants. Use when the user asks to render, export or produce the final video file.
argument-hint: "<project> [--lang pl|all] [--quality draft|standard|high]"
allowed-tools: Bash(node:*), Read
---

# Render

Engine: `node "${CLAUDE_PLUGIN_ROOT}/scripts/reels.mjs" --data-dir "${CLAUDE_PLUGIN_DATA}" <command>`
(`reels <command>` below).

1. `reels validate-config <project>` — must have no errors (render refuses otherwise).
2. `reels render <project> --lang all` (or `--lang pl,en`). Options: `--quality high` (default,
   CRF 18), `standard`, `draft` (half size); `--no-cover`; `--concurrency 4`. Rendering 20–30 s
   takes a few minutes; run it in the background if the user wants to keep working.
3. Read the summary. Each variant shows `validation PASSED / FAILED / INCOMPLETE`.

Outputs in `reels-projects/<id>/output/` (one language: plain names; several: `-<lang>` suffix):
`reel.mp4`, `cover.png`, `subtitles.srt`, `instagram.txt`, `facebook.txt`, `metadata.json`,
`validation.json`, `publish-manifest.json` (approval pending; nothing is published).

After rendering, open `previews/frames/<lang>/contact-sheet.png` and 2–3 frames with Read and
check them visually. Report the result truthfully: file paths, duration, validation status, every
error and warning, and checks that were skipped. If validation failed, fix the cause (see
`validate` skill) and render again instead of presenting the file as ready.
