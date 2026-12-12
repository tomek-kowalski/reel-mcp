# Recording websites and applications

`reels record <project>` runs every entry of `project.json` → `recordings` with Playwright
Chromium (or an installed Chrome/Edge via `channel`).

## Recording fields

| Field | Default | Notes |
|---|---|---|
| `id` | required | output `recordings/<id>.mp4` |
| `url` | required | public URL or `http://localhost:…` (no tunnel needed) |
| `viewport` | 430×932 | CSS pixels; frames are captured at this size |
| `device` | – | Playwright device name, e.g. `"iPhone 15 Pro"`, `"Pixel 7"` |
| `deviceScaleFactor` | 2 | device pixel ratio for the page |
| `colorScheme`, `locale` | light, – | |
| `capture` | `screencast` | `screencast` (CDP JPEG frames, sharp) or `video` (Playwright recordVideo) |
| `readiness` | see below | |
| `actions` | `[]` | see below |
| `maxDuration` | 60 | seconds; remaining actions are skipped with a warning |
| `showCursor` | true | injects a visible cursor that follows the real pointer events |
| `hideSelectors` | `[]` | e.g. cookie banners, chat widgets |
| `safety` | safe defaults | see below |
| `channel`, `browserArgs` | – | `"chrome"`, `"msedge"`; extra Chromium flags |

## Readiness detection

All enabled steps run in order, each bounded by `timeoutMs` (45 s):

1. DOM content loaded, optional `selector` visible;
2. `network`: no request in flight for `idleMs` (long-polling/streams ignored after 10 s);
3. `fonts`: `document.fonts.ready`; `images`: all `<img>` complete;
4. `expression`: a JS expression becomes truthy (e.g. `window.__APP_READY__ === true`, or
   `document.querySelector('canvas')?.dataset.loaded === '1'`);
5. `webgl`: the app created a WebGL context (counted by an init script without touching the
   app's canvas), the canvas shows non-blank pixels, and successive captures are identical for
   `stableFrames` samples. Continuous animations end this step after 10 s with a warning.
6. `domQuietMs`: no DOM mutations for that long.

Recording starts when the page is ready, so loading screens are not in the video.

## Actions

| Action | Fields |
|---|---|
| `goto` | `url` (relative allowed); waits for readiness again |
| `wait` | `ms` — pacing only |
| `waitForSelector` | `selector`, `state` |
| `waitForExpression` | `expression` |
| `waitForReady` | re-runs readiness |
| `click` / `hover` / `move` | `target` `{selector}` or `{x,y}`; `move.durationMs` |
| `fill` | `selector`, `value`, `typeDelayMs` (typed visibly) |
| `select` / `check` | `selector`, `value` / `checked` |
| `press` | `key` |
| `scroll` | `by` px or `to` selector, `durationMs` (smooth wheel) |
| `drag` | `from`, `to` (target or `{dx,dy}`), `durationMs` (sliders, drag-and-drop) |
| `orbit` | `selector` (canvas), `degrees`, `pixelsPerDegree`, `vertical`, `durationMs` — rotate 3D views |
| `wheel` | `selector`, `deltaY`, `steps` — zoom 3D views |
| `screenshot` | `name`, `fullPage` → `recordings/<id>/<name>.png` |

Every action accepts `pauseAfter` (ms, default 400) and `label` (written to the timeline).
Pointer movement follows eased, slightly curved paths and is timed by the wall clock, so a slow
WebGL page does not slow the motion down.

### 3D configurators

Typical sequence: `orbit` to show the model, `click` material swatches, `drag` dimension sliders,
`click` door/drawer toggles, `click` "add module", `wheel` or `orbit` with `vertical` for camera
changes. Set `readiness.webgl: true` and an app-specific `expression` if the app exposes one.

### Extending

`recorder/src/actions.ts` exports `registerAction(name, handler)` for custom TypeScript actions
(handler receives the Playwright page, the timeline and the pointer state).

## Safety

- Mutating requests (POST/PUT/PATCH/DELETE) are aborted unless a regex in
  `safety.allowRequests` matches (e.g. a GraphQL read endpoint that uses POST).
- Checkout, payment (Stripe, PayPal, Przelewy24, PayU, Klarna), WooCommerce checkout and Facebook
  publishing endpoints are always denied; add more with `safety.denyUrls`.
- Clicks on elements labelled like buy/pay/order/subscribe/send/publish/delete (EN/PL/DE), or
  submitting checkout/contact/comment forms, are refused unless `allowRisky: true` is set on that
  click — only for harmless UI.
- Service workers are blocked so interception sees every request.

## Outputs

`recordings/<id>.mp4` (H.264, yuv420p, 30 fps), `<id>.timeline.json` (pointer events, clicks,
labels), `<id>.meta.json` (config hash for caching, readiness timings, warnings, blocked
requests), `<id>/poster.png`, screenshots. Unchanged configurations are not re-recorded.
