---
name: brand
description: Create, list, select, edit and validate reusable brand profiles (logo, colours, fonts, backgrounds, animation style, tone of voice, calls to action, social handles, facts with sources) for Reels. Use when the user mentions brand profile, brand colours, logo, brand kit or wants videos in a company's style.
argument-hint: "list | show <id> | create | select <id> | set <id> <path> <value> | validate"
allowed-tools: Bash(node:*), Read, Write, Edit, WebFetch
---

# Brand profiles

Engine: `node "${CLAUDE_PLUGIN_ROOT}/scripts/reels.mjs" --data-dir "${CLAUDE_PLUGIN_DATA}" <command>`
(`reels <command>` below).

Profiles are folders with `brand.json` plus their files (logos, fonts). Lookup order:
1. project: `<cwd>/.reels/brands/<id>/` (shared with the repository),
2. user: `~/.reels/brands/<id>/` (all projects of this user; survives plugin updates),
3. bundled examples (read-only): `foreachurl`, `demo-studio`.

Commands: `reels brand list`, `show <id>`, `create --file brand.json [--scope user|project]
[--assets <dir>]`, `copy <id> --scope user [--as new-id]`, `select <id> [--scope]`,
`set <id> colors.primary "#0087FE"`, `validate [id]`.

## Creating a profile

1. Gather real brand data: the website (fetch it; read CSS custom properties for colours and
   font families), supplied logo files (prefer SVG or PNG ≥ 1000 px wide; a light version for dark
   backgrounds), tone of voice, CTAs per language, social handles.
2. Write `brand.json` (schema: `${CLAUDE_PLUGIN_ROOT}/schemas/src/brand.ts`, full field list in
   `${CLAUDE_PLUGIN_ROOT}/documentation/brand-profiles.md`). Store only facts with a `source` in
   `facts`; these are the only product claims videos may use without further material.
3. `reels brand create --file brand.json --scope user --assets ./brand-files`, then
   `reels brand validate <id>` and render a still of an existing project to check the look.

Do not copy a third party's branding for unrelated work, and never put secrets in profiles.
