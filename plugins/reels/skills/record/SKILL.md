---
name: record
description: Record real interactions with a website or web application (public sites, localhost dev servers, React/Next.js, WordPress/WooCommerce, Three.js/React Three Fiber 3D configurators) with Playwright for use in a Reel. Use when the user wants a screen recording, website capture, app demo footage or 3D configurator interaction video.
argument-hint: "<project> [--only <recording-id>] [--force]"
allowed-tools: Bash(node:*), Read, Write, Edit, Glob, Grep, WebFetch
---

# Record websites and apps

Engine: `node "${CLAUDE_PLUGIN_ROOT}/scripts/reels.mjs" --data-dir "${CLAUDE_PLUGIN_DATA}" <command>`
(`reels <command>` below). Recording needs Playwright Chromium (`reels setup --with-browsers`) or
an installed Chrome/Edge (`"channel": "chrome"` / `"msedge"` in the recording).

## 1. Learn the page

Before writing actions, find stable selectors: read the app's source when it is local, or fetch
the page. Prefer `data-*`, ids, roles and visible text (`text=Add shelf`, `role=button[name="…"]`)
over brittle CSS paths. For localhost apps, make sure the dev server is running (start it in the
background if the user agrees); no tunnel is needed — the browser runs on this machine.

## 2. Describe the recording in project.json

```json
"recordings": [{
  "id": "configurator",
  "url": "http://localhost:5173/configurator",
  "viewport": { "width": 430, "height": 860 },
  "readiness": { "webgl": true, "expression": "window.__APP_READY__ === true", "selector": "#canvas" },
  "hideSelectors": ["#cookie-banner"],
  "maxDuration": 25,
  "actions": [
    { "action": "orbit", "selector": "canvas", "degrees": 90, "durationMs": 1800, "label": "rotate" },
    { "action": "click", "target": { "selector": "text=Dąb" }, "label": "material" },
    { "action": "drag", "from": { "selector": "#width" }, "to": { "dx": 120, "dy": 0 }, "durationMs": 1200 },
    { "action": "click", "target": { "selector": "[data-action=open-door]" } },
    { "action": "scroll", "by": 600, "durationMs": 1500 },
    { "action": "screenshot", "name": "final-state" }
  ]
}]
```

Actions: `goto`, `wait` (pacing only), `waitForSelector`, `waitForExpression`, `waitForReady`,
`click`, `hover`, `move`, `fill`, `select`, `check`, `press`, `scroll`, `drag`, `orbit` (3D
rotation by dragging), `wheel` (zoom), `screenshot`. Each has `pauseAfter` (ms) and `label`.
Full reference: `${CLAUDE_PLUGIN_ROOT}/documentation/recording.md`.

Readiness never relies on sleeps: DOM, network idle, fonts, images, DOM quiet, optional selector
and JS expression, and for WebGL apps the app's own WebGL context + a rendered, visually stable
canvas. Continuous animations are detected and reported as a warning.

## 3. Record

`reels record <project>` (re-uses a recording whose configuration did not change; `--force`
re-records; `--only id1,id2`). Outputs `recordings/<id>.mp4` (H.264, starting when the app was
ready), `<id>.timeline.json` (pointer/click events used for click highlights), `<id>.meta.json`
and screenshots in `recordings/<id>/`.

## 4. Check

Read the result line: warnings (stability, skipped actions) and the number of blocked requests.
Extract a frame or two (`reels stills` after adding the scene, or read `recordings/<id>/poster.png`)
and confirm the footage shows what was intended. If an action failed, fix the selector — do not
replace real footage with a mock-up.

## Safety (never override for real side effects)

Mutating requests (POST/PUT/PATCH/DELETE) are aborted unless listed in `safety.allowRequests`;
payment/checkout URLs are always denied; clicks on buttons labelled like buy/pay/order/send/
publish/delete (EN/PL/DE) are refused. `allowRisky: true` exists only for harmless UI that happens
to match (e.g. a "Send to preview" toggle) — never use it to place orders, pay, publish or send.
