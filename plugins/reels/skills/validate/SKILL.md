---
name: validate
description: Validate a Reel project and its rendered MP4s — schema, scene timing, transitions, assets, translations, text overflow, safe zones, caption position, resolution, duration, frame rate, codecs, pixel format, fast start, file integrity, black frames and audio clipping — and inspect frames visually. Use when the user asks to check, verify, QA or validate a video or project.
argument-hint: "<project> [--lang pl] [--file path.mp4]"
allowed-tools: Bash(node:*), Read
---

# Validate

Engine: `node "${CLAUDE_PLUGIN_ROOT}/scripts/reels.mjs" --data-dir "${CLAUDE_PLUGIN_DATA}" <command>`
(`reels <command>` below).

- **Before rendering**: `reels validate-config <project>` — schema/migrations, timing and
  transition overlap, total duration vs platform profiles, missing/unsupported assets, missing
  translations, empty texts, voice-over without audio, caption timing, text-fit estimates per
  language.
- **After rendering** (runs automatically in `reels render`): FFprobe and decoding checks plus
  the real browser layout measured during the render (overflow, safe zone, caption position,
  minimum text size). Report: `output/validation.json`.
- **Standalone** for an existing file: `reels validate <project> [--file x.mp4]` → writes
  `output/validation-standalone.json`. Layout checks need a render and are marked skipped.

Severity: `errors` (must fix), `warnings` (should fix or consciously accept), `recommendations`.
Status `passed` requires zero errors and every required check executed; skipped required checks
give `incomplete` — never describe that as passed.

Always look at the extracted frames (`previews/frames/<lang>/frame-*.png`, `contact-sheet.png`)
with Read and judge them: readable text, nothing cut off, correct language, brand colours, no
placeholder or error boxes ("Missing asset"), recording visible and in focus.

Common fixes: overflow → shorten the text or lower `typography.scale`; safe-zone → move text or
switch layout; black frames → check recordings/background media; clipping → `reels audio
normalize <project>`; duration → `revise` with `fit-duration`.

Platform values come from `${CLAUDE_PLUGIN_ROOT}/config/platforms.json` (with sources and
verification date). Safe zones are recommendations, not guarantees; say so when reporting.
