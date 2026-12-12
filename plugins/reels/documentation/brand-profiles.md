# Brand profiles

A profile is a folder `<id>/brand.json` plus its files. Schema: `schemas/src/brand.ts`
(JSON Schema: `schemas/json/brand.schema.json`).

Lookup order: project `<cwd>/.reels/brands/`, user `~/.reels/brands/` (or `$REELS_HOME/brands`),
bundled examples in the plugin (`foreachurl`, `demo-studio`, read-only). The selected default is
stored in `.reels/config.json` (project) or `~/.reels/config.json` (user).

| Field | Notes |
|---|---|
| `id`, `companyName`, `website` | |
| `logos` | `primary` (for light backgrounds), `light` (for dark), `dark`, `icon` — paths relative to the folder; SVG or PNG ≥ 1000 px |
| `colors` | `primary`, `secondary`, `accent`, `background`, `surface`, `text`, `mutedText` |
| `typography` | `heading`/`body`: `{family, src?, weight, fallback}` (`src` = font file in the folder or https URL), `uppercaseHeadings`, `letterSpacing` |
| `backgrounds` | Background presets cycled by scenes with `background: {type: "brand"}` |
| `animation` | `energy`, `defaultTransition`, `cornerRadius` |
| `tone` | `description`, `do[]`, `dont[]` — guidance for scripts |
| `defaultLanguage` | |
| `ctas` | per language, e.g. `{ "pl": ["Umów konsultację"] }` |
| `social` | `instagram`, `facebook`, `tiktok`, `linkedin`, `youtube` handles (shown in outros) |
| `hashtags` | per language, appended to descriptions |
| `intro`, `outro` | preferences used when composing scenes |
| `assets` | named reusable files |
| `facts` | `{text, source}` — the only claims usable without other evidence |

The rendering engine contains no brand values; without a profile a neutral palette is used.

## ForeachURL example

`brands/foreachurl/brand.json` was built from the public site https://foreachurl.app (colours and
font from the site stylesheet: `--color-primary #0087FE`, `--color-space #131862`,
`--color-space-deep #0A0416`, `--color-highlight #7FC8FF`, Plus Jakarta Sans). The site's logo is
only embedded as a 100×50 px image, which is too small for 1080 px video, so the profile uses a
text wordmark; add a high-resolution logo (`logos.light`) for production use. Facts quote the
site with their URLs.
