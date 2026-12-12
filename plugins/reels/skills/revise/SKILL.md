---
name: revise
description: Modify an existing Reel project from natural-language feedback — shorter intro, new background, more dynamic animations, different language, removed or added scenes, new call to action, a 15-second cut — while keeping recordings and assets. Use when the user asks to change, edit, adjust, shorten, translate or re-cut an existing video.
argument-hint: "<project> <what to change>"
allowed-tools: Bash(node:*), Read, Write, Edit
---

# Revise a project

Engine: `node "${CLAUDE_PLUGIN_ROOT}/scripts/reels.mjs" --data-dir "${CLAUDE_PLUGIN_DATA}" <command>`
(`reels <command>` below).

1. `reels info <project>` to see scenes, timing and recordings.
2. Translate the request into operations and apply them atomically:
   `reels revise <project> --ops '<json array>'` (a backup goes to `history/`; `reels undo` restores).
3. `reels validate-config <project>`, then `reels stills` or `reels draft` to show the change, and
   `reels render` when the user is happy.

| Request | Operation(s) |
|---|---|
| Make the introduction shorter | `{"op":"set-duration","scene":"hook","seconds":2}` |
| Create a 15-second version | `{"op":"fit-duration","seconds":15}` (or duplicate the project first: copy the folder, change `id`) |
| Remove the third scene | `{"op":"remove-scene","scene":"<id of 3rd scene>"}` |
| Replace the background | `{"op":"set-background","scene":"all","background":{"type":"gradient","colors":["#0A0416","#131862"]}}` |
| More dynamic animations | `{"op":"set-energy","energy":"dynamic"}` + faster transitions via `set-transition` |
| Change the text to German | `{"op":"set-languages","languages":["de"],"default":"de"}` + `set-text` for every text (and captions/social via `set`) |
| Add a product demonstration | record if needed (`record` skill), then `{"op":"add-scene","after":"hook","scene":{…}}` |
| Replace the call to action | `{"op":"set-text","scene":"cta","key":"text","language":"pl","value":"…"}` |
| Anything else | `{"op":"set","path":"scenes.demo.props.mockup","value":"browser"}` (null deletes) |

All ops: `set-duration`, `fit-duration`, `remove-scene`, `move-scene`, `duplicate-scene`,
`add-scene`, `set`, `set-text`, `set-background`, `set-energy`, `set-languages`,
`set-transition`. Paths accept scene ids: `scenes.<id>.props.text`.

Rules: change only what was asked; keep recordings (re-record only when the requested change needs
new footage); keep claims sourced; after language changes check every text, caption and social
copy exists for the new language (validate-config reports missing translations).
