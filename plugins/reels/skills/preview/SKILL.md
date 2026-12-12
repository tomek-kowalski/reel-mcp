---
name: preview
description: Preview a Reel project before the final render — scene stills, contact sheets, quick low-resolution draft MP4s, single-scene previews and Remotion Studio for timeline scrubbing. Use when the user wants to see, preview, check or review a video before rendering it.
argument-hint: "<project> [--scene id] [--lang pl]"
allowed-tools: Bash(node:*), Read
---

# Preview

Engine: `node "${CLAUDE_PLUGIN_ROOT}/scripts/reels.mjs" --data-dir "${CLAUDE_PLUGIN_DATA}" <command>`
(`reels <command>` below).

| Need | Command | Result |
|---|---|---|
| A frame per scene | `reels stills <project> [--lang de]` | `previews/stills/<lang>/frame-NNNNN.png` |
| Specific frames | `reels stills <project> --frames 0,45,300` | PNGs of those frames |
| One scene | `reels stills <project> --scene demo` | frames of that scene only |
| Fast draft video | `reels draft <project> [--lang pl] [--scene id]` | `previews/reel*.mp4` at 50 % size + contact sheet |
| Timeline, scrubbing | `reels preview <project> [--lang pl] [--scene id]` | Remotion Studio on http://localhost:3123 |

- Look at stills and `previews/frames/<lang>/contact-sheet.png` yourself with Read before
  showing them; point out problems (cropped text, low contrast, wrong language, empty frames).
- Remotion Studio is a long-running server: start it with `run_in_background` and give the user
  the URL; it stops when the process is stopped. Composition "Reel" shows the timeline; scenes are
  named sequences.
- Drafts are not for publishing (validation marks them as drafts).
