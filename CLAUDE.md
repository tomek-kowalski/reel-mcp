# reel-mcp: development rules

This repository is a Claude Code plugin marketplace (`.claude-plugin/marketplace.json`,
`foreachurl-reel-mcp-plugins`) with one plugin, `plugins/reels`. The plugin creates real MP4 Reels with
Remotion, Playwright and FFmpeg. This is a **public** repository: no client data, credentials,
private paths or generated media.

## Layout

- `plugins/reels/skills/*/SKILL.md`: user-facing workflows. They call the engine only through
  `node "${CLAUDE_PLUGIN_ROOT}/scripts/reels.mjs" --data-dir "${CLAUDE_PLUGIN_DATA}" …`.
- `plugins/reels/scripts/reels.mjs`: dependency-free launcher and bootstrap. Plain JS only.
- `plugins/reels/core/src`: CLI and orchestration (Node). `commands/` holds the thin CLI handlers.
- `plugins/reels/renderer/src`: Remotion/React only, bundled by webpack. No Node APIs.
- `plugins/reels/recorder/src`: Playwright only.
- `plugins/reels/schemas/src`: Zod schemas, the single source of truth for data shapes.
  Regenerate `schemas/json` with `node plugins/reels/scripts/generate-schemas.ts` after changes.
- `plugins/reels/config/platforms.json`: every platform-specific number, with sources and a date.
- `tests/unit|integration|e2e`: Vitest projects. `examples/`: demo app and example project.

## Conventions

- TypeScript strict, ESM, **erasable syntax only**: Node runs `.ts` files directly. No enums,
  namespaces or constructor parameter properties. Import with explicit `.ts`/`.tsx` extensions and
  use `import type` for types.
- Never write into the plugin directory at runtime. Writable locations come from
  `core/src/paths.ts` (`dataDir`, `reelsHome`, `projectsDir`). No hardcoded absolute paths; use
  `node:path` and `toPosix` for URLs/JSON.
- No branding in engine code. Brand values come from profiles. ForeachURL is only an example
  profile.
- Rendering must be deterministic: animate with `useCurrentFrame`/`interpolate`/`spring` only. No
  CSS animations, transitions, timers or unseeded randomness in compositions.
- Text in compositions goes through `AutoFitText` or carries `data-reels-text` and `data-text` so
  the layout probe can validate it.
- Validation is honest: a check that did not run is `skipped`, and `Report.status()` then returns
  `incomplete`. Never mark something passed without executing it.
- The FFmpeg features used must exist in Remotion's bundled build (no `blackdetect`, `tile` or
  `fps` filters; use PNG/WAV pipes and decode in JS).
- Recording never performs irreversible actions. Keep the safety guard strict and covered by tests.
- Content rules for generated videos: no invented claims, testimonials or statistics; provenance
  is required in the schema; no unlicensed music; no fabricated narration.
- Keep modules small and independently testable. Add tests with every change (unit first,
  integration for rendering, e2e for the full pipeline).

## Commands

```bash
npm run setup               # install root + plugin dependencies
npm run check               # typecheck + lint + manifests + unit tests
npm run test:integration    # real renders
npm run test:e2e            # demo app → record → render → validate
npm run build               # Remotion bundle check
node plugins/reels/scripts/reels.mjs help
```

Never claim tests pass or videos rendered without running them. Never commit `*.mp4`, recordings,
`.cache/`, `output/` or `previews/`.
