# Audio, voice-over, captions and TTS

Videos work without audio (no audio stream is written). When audio is present it is AAC 48 kHz.

## Music

```json
"audio": { "music": { "source": "assets/music/track.mp3", "license": "CC BY 4.0 — Artist — https://…", "volume": 0.5,
  "fadeIn": 0.8, "fadeOut": 1.2, "loop": true, "ducking": { "enabled": true, "volume": 0.18, "rampSeconds": 0.3 } } }
```

`license` is required. The plugin never downloads music.

## Voice-over

Per language, either one supplied file (`file`) or timed `segments` (`start`, `text`, `file`).
Segments without files need a TTS provider; otherwise validation fails — narration is never
invented. Music is ducked while narration plays.

## Normalization

`reels audio analyze <project>` measures EBU R128 loudness (FFmpeg `loudnorm`), peak and RMS.
`reels audio normalize <project>` stores `gainDb` for music (target −6 dB below `targetLufs`) and
voice-over (`targetLufs`, default −14 LUFS) keeping peaks below −1 dBFS. The rendered file is
checked for clipping and loudness during validation.

## Captions

`captions.cues.<lang>` = `[{start, end, text}]`, or generated from voice-over segments
(`fromVoiceover`). Burned in by default (inside the safe zone) and exported as SRT.
Style: `fontSize`, `color`, `background`, `highlightColor`, `position` (0–1), `maxWidth`,
`uppercase`, `fontWeight`.

## TTS providers (optional)

The core has no API keys and no paid services. To synthesize narration, configure a local command
in `.reels/tts.json` (project) or `~/.reels/tts.json` (user), e.g. Piper:

```json
{ "provider": "command", "command": "piper", "args": ["--model", "{voice}", "--output_file", "{out}"],
  "stdin": "{text}", "voices": { "pl": "pl_PL-gosia-medium.onnx", "en": "en_US-amy-medium.onnx" }, "extension": "wav" }
```

Placeholders: `{text}`, `{out}`, `{lang}`, `{voice}`. Then `reels tts <project> [--lang pl]`.
Other providers implement the `TtsProvider` interface in `core/src/tts.ts`.
