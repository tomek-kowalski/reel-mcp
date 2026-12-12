# Hand-off to a publishing system (Meta MCP)

The plugin creates videos; it never publishes. After `reels render`, the output folder contains a
predictable hand-off file, `output/publish-manifest.json`:

```json
{
  "schema": "reels.publish-manifest/v1",
  "projectId": "demo",
  "title": "…",
  "platforms": ["instagram", "facebook"],
  "approval": { "required": true, "status": "pending", "note": "…" },
  "variants": [
    {
      "language": "pl",
      "video": "reel-pl.mp4",
      "cover": "cover-pl.png",
      "subtitles": "subtitles-pl.srt",
      "descriptions": { "instagram": "instagram-pl.txt", "facebook": "facebook-pl.txt" },
      "durationSeconds": 21.5,
      "validation": "passed",
      "readyForReview": true
    }
  ]
}
```

Paths are relative to the manifest. Technical details are in `metadata.json`, checks in
`validation.json`.

## Rules for a publishing integration

- Read the manifest; publish only variants with `validation: "passed"`.
- Show the person the exact video, cover and description, and publish only after their explicit
  approval in the publishing tool. The reels plugin does not call publishing APIs and does not
  change `approval.status`.
- The existing Meta MCP server stays separate: no code from it is copied into this plugin and
  this plugin does not modify it. A Claude session can pass the manifest's file paths to that
  server's draft/upload tools when the user asks.
