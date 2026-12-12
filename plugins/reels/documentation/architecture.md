# Architecture

```
plugins/reels/
├── .claude-plugin/plugin.json   manifest
├── skills/<name>/SKILL.md       instructions (create, storyboard, record, preview, render, validate, brand, revise)
├── agents/                      reels-director (storyboards), reels-qa (frame review)
├── scripts/reels.mjs            dependency-free launcher + bootstrap
├── core/src/                    CLI, project I/O, validation, render orchestration (Node, TypeScript)
├── renderer/src/                Remotion compositions: scenes, primitives, components (React)
├── recorder/src/                Playwright recorder: readiness, actions, safety, screencast
├── schemas/src/                 Zod schemas + migrations (project, scenes, recording, brand, storyboard, platform)
├── schemas/json/                generated JSON Schemas for editors
├── config/platforms.json        platform profiles (Instagram, Facebook) with sources
├── templates/                   project templates (scene structures without text)
├── brands/                      bundled example brand profiles (read-only)
└── documentation/
```

## Separation

| Concern | Location | Writable? |
|---|---|---|
| Plugin instructions | `skills/`, `agents/` | no |
| Engine code | `core/`, `renderer/`, `recorder/`, `schemas/` | no |
| Engine dependencies | `${CLAUDE_PLUGIN_DATA}/deps/<lock-hash>/node_modules` | yes (bootstrap) |
| Engine copy that runs | `${CLAUDE_PLUGIN_DATA}/engines/<source-hash>/` | yes (bootstrap) |
| Brand profiles | `<cwd>/.reels/brands`, `~/.reels/brands` | yes |
| Projects, assets, recordings, renders | `<cwd>/reels-projects/<id>/` | yes |
| Render caches | `<project>/.cache/` | yes |

The installed plugin folder is treated as read-only and can be replaced by updates at any time.
`scripts/reels.mjs` copies the engine into the plugin data directory and installs its locked npm
dependencies there (`npm ci --omit=dev`), keyed by content hashes: unchanged versions never
reinstall, updates install once, the previous version is kept, older ones are pruned. In a
development checkout with `node_modules` present it runs in place.

## Rendering pipeline

1. `core/src/project.ts` reads `project.json`, migrates (`schemas/src/migrations.ts`), validates (Zod).
2. `validate-config.ts` checks timing, assets, translations, platform rules, text-fit estimates.
3. `media-info.ts` probes media with FFprobe; `render-props.ts` resolves texts per language,
   brand values, asset paths, caption cues, audio mix and recording timelines into
   `ReelRenderProps` (plain JSON).
4. `bundle.ts` stages referenced files into `.cache/public` (hard links), bundles the Remotion
   entry (plus `compositions/index.tsx` if present) once per render command.
5. `render.ts` → `renderMedia` (H.264, CRF, yuv420p, BT.709, AAC) per language, FFmpeg remux with
   `+faststart`, cover via `renderStill`, SRT, descriptions, metadata, publish manifest.
6. The compositions log text bounding boxes (`[reels:layout]`) during rendering; `layout-check.ts`
   turns them into overflow/safe-zone/caption findings. `validate-output.ts` adds FFprobe,
   MP4 box, decode, black-frame, audio and frame-extraction checks.

All animation is a function of the frame (`useCurrentFrame`, `interpolate`, `spring`); no CSS
animations, timers or randomness without a seed.

## FFmpeg

`ffmpeg.ts` uses `$REELS_FFMPEG`/`$REELS_FFPROBE`, then FFmpeg on PATH, then the build shipped
with Remotion (`@remotion/compositor-*`). The validator only needs features present in the
Remotion build (PNG/WAV pipes, `scale`, `loudnorm`), decoding frames and audio in JavaScript.
