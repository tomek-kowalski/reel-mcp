# project.json reference (schemaVersion 1)

The source of truth is the Zod schema in `schemas/src/video-config.ts` and `schemas/src/scenes.ts`.
A generated JSON Schema for editors lives in `schemas/json/video-config.schema.json`.

## Top level

| Field | Type | Default | Notes |
|---|---|---|---|
| `schemaVersion` | `1` | required | Older documents are migrated (`reels migrate`). |
| `id` | id | required | lowercase, digits, `-`, `_` |
| `meta` | object | `{}` | `title`, `objective`, `audience`, `sources[]` (material the claims come from) |
| `language` | code | required | default language |
| `languages` | code[] | `[language]` | variants rendered as `reel-<lang>.mp4` |
| `platforms` | `instagram`/`facebook`[] | both | platform profiles in `config/platforms.json` |
| `format` | `{width,height,fps}` | 1080×1920 @30 | |
| `brandProfile` | id | selected brand | `reels brand list` |
| `assets` | map | `{}` | named assets: `{ "music": { "path": "assets/track.mp3", "license": "…" } }` |
| `recordings` | Recording[] | `[]` | see recording.md |
| `background` | Background | `{type:"brand"}` | default background for scenes |
| `transition` | Transition | brand default | default transition between scenes |
| `typography` | object | | `headingFont`, `bodyFont`, `scale` (0.6–1.6), `uppercaseHeadings`, `headingWeight` |
| `energy` | `calm`/`balanced`/`dynamic` | brand | spring stiffness, stagger, transition speed |
| `scenes` | Scene[] | required | |
| `audio` | object | | `music`, `voiceover` per language, `targetLufs` (-14) |
| `captions` | object | enabled | `burnIn`, `style`, `cues` per language, `fromVoiceover` |
| `safeZone` | `{top,bottom,left,right}` | platform | fractions of the frame |
| `output` | object | | `quality`, `crf`, `x264Preset`, `audioBitrate`, `fileName`, `cover` |
| `social` | per language | `{}` | `{ "pl": { "instagram": {caption, hashtags[]}, "facebook": {…} } }` |

Texts (`LocalizedText`) are either a plain string or `{ "pl": "…", "en": "…", "de": "…" }`.
Asset references are project-relative paths (`assets/…`, `recordings/…`), keys of `assets`, or
`https://` URLs. Absolute paths and `..` are rejected.

## Scene (common fields)

`id`, `type`, `duration` (seconds), optional `background`, `transition` (to the next scene:
`type` none/fade/slide/wipe/flip/zoom/clock-wipe, `duration`, `direction`), `overlays[]`
(text badge, image, picture-in-picture `pip`, `progress` bar, `logo`), `note`.

Transitions overlap neighbouring scenes: total = Σ durations − Σ transition durations.

## Scene types and props

| Type | Props |
|---|---|
| `hook` | `text`, `subtext?`, `emphasis[]` (highlighted words), `animation`, `layout` center/top/bottom, `media?` |
| `title` | `title`, `subtitle?`, `eyebrow?`, `animation` |
| `product-intro` | `name`, `tagline?`, `image?`, `mockup` none/phone/tablet/browser/laptop |
| `product-demo` | `source`, `startFrom`, `playbackRate`, `mockup` (phone), `caption?`, `zoom[]` keyframes `{at,scale,x,y}`, `cursor?` `{highlightClicks, draw, timeline?}`, `tilt` |
| `website-demo` | as product-demo, `mockup` browser, `url?` shown in the address bar |
| `features` | `title?`, `items[]` (text or `{text, icon}`), `layout` list/cards/grid, `animation` |
| `before-after` | `before{source,label}`, `after{…}`, `mode` wipe/split/sequence |
| `problem-solution` | `problem`, `solution`, `problemMedia?`, `solutionMedia?`, `split` |
| `comparison` | `title?`, `left{label,items[]}`, `right{…}`, `highlight` |
| `gallery` | `images[]{source,caption?}`, `layout` carousel/grid/ken-burns/stack |
| `split-screen` | `first{source,label?}`, `second{…}`, `orientation` |
| `testimonial` | `quote`, `author`, `role?`, `avatar?`, **`provenance`** (required) |
| `statistics` | `title?`, `items[]{value,decimals,prefix,suffix,label}`, **`provenance`** (required) |
| `logo-reveal` | `logo?`, `tagline?`, `style` scale/mask/blur/spin |
| `cta` | `text`, `subtext?`, `button?`, `url?`, `animation`, `showLogo` |
| `outro` | `text?`, `showLogo`, `showHandles`, `showWebsite` |
| `custom` | `component` (exported from `compositions/index.tsx`), `props` |

Animations: none, fade, slide-up/down/left/right, scale, zoom, spring-pop, reveal, mask,
typewriter, stagger, highlight, blur-in.

Backgrounds: `brand`, `solid{color}`, `gradient{colors,angle,animate}`, `mesh{colors}`,
`image{source,fit,kenBurns,dim,blur}`, `video{source,startFrom,muted,dim,blur}`.

## Custom compositions

Create `compositions/index.tsx` in the project:

```tsx
import React from 'react';
import { useReel, SafeBox, AutoFitText, useAnim, entranceStyle, type CustomSceneProps } from '@reels/renderer';

const Countdown: React.FC<CustomSceneProps> = ({ sceneId, props }) => {
  const { p } = useAnim();
  return (
    <SafeBox>
      <div style={entranceStyle('spring-pop', p(0))}>
        <AutoFitText probeKey={`${sceneId}:title`} text={String(props.title)} width={900} height={300} max={110} />
      </div>
    </SafeBox>
  );
};

export const components = { Countdown };
```

and use `{ "type": "custom", "props": { "component": "Countdown", "props": { "title": "…" } } }`.
Animate only with `useCurrentFrame()`-based values (no CSS animations or timers).

## Migrations

`schemas/src/migrations.ts` upgrades documents one version at a time. Version 0 (unversioned
drafts with `lang`, `brand`, `resolution`, `kind`, `durationInSeconds`) migrates to 1.
