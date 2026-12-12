---
name: storyboard
description: Write the creative concept, script and storyboard for a Reel (storyboard.json) from a marketing objective and the user's real material. Use when the user asks for a script, scenario, storyboard, concept, hook ideas or scene plan for a short vertical video.
argument-hint: "[project id or objective]"
allowed-tools: Bash(node:*), Read, Write, Edit, Glob, Grep
---

# Storyboard

Run the engine as `node "${CLAUDE_PLUGIN_ROOT}/scripts/reels.mjs" --data-dir "${CLAUDE_PLUGIN_DATA}" <command>`
(written `reels <command>` below).

## Inputs to establish

Objective (awareness, demo, launch, lead), audience, platform, language(s), length, brand profile
(`reels brand show <id>` — use its tone, CTAs and `facts`), available assets, and what can be
recorded. If a key input is missing and the user did not ask for full automation, ask once.

## Writing rules

- Only claims supported by the material; list each in `claims` with its source. If a claim
  is missing evidence, leave it out (never "about 50% faster" without a source).
- First 1–2 s must hook: a concrete benefit or a visible action, not a logo.
- One idea per scene; on-screen text ≤ 7 words for hooks/CTAs, ≤ 6 words per feature item.
- Show the product working (recording) rather than describing it.
- Vary scene types, animations and transitions; alternate full-bleed media and text scenes.
- Pacing: hooks 2–3 s, demo 6–12 s, features 4–6 s, CTA 3–4 s. Total 15–30 s unless asked.
- Write text for every requested language natively (not word-for-word); German and Polish run
  longer — keep them short.
- Keep text away from the top 14 % and bottom 35 % (platform UI); the engine enforces this.

## Output

Write `reels-projects/<id>/storyboard.json` (schema `storyboardSchema` in
`${CLAUDE_PLUGIN_ROOT}/schemas/src/storyboard.ts`):

```json
{
  "projectId": "configurator-pl",
  "objective": "…", "audience": "…", "platforms": ["instagram"], "language": "pl",
  "concept": { "title": "…", "idea": "…", "hook": "…", "visualStyle": "…", "pacing": "dynamic" },
  "scenes": [
    { "id": "hook", "purpose": "stop the scroll", "visual": "…", "onScreenText": "…", "duration": 2.5 },
    { "id": "demo", "purpose": "show configuring", "visual": "recording", "recording": "configurator", "duration": 10 }
  ],
  "claims": [{ "claim": "Zmiana wymiarów na żywo", "source": "https://… (observed in the app)" }],
  "missingAssets": []
}
```

Validate with `reels storyboard <project>`. Then translate the storyboard into `project.json`
scenes (see the `create` skill) and show the user a short summary: concept, scene list with
durations, the claims and their sources, and missing assets.
