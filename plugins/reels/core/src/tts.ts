import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { reelsHome } from './paths.ts';
import { ReelsError } from './report.ts';

/**
 * Text-to-speech is optional. The core never fabricates narration: voice-over comes from a
 * supplied recording or from a provider the user configured explicitly.
 */
export interface TtsRequest {
  text: string;
  language: string;
  voice?: string;
  outFile: string;
}

export interface TtsProvider {
  readonly id: string;
  synthesize(req: TtsRequest): Promise<void>;
}

/**
 * Runs a local command, e.g. Piper: {"provider":"command","command":"piper",
 * "args":["--model","{voice}","--output_file","{out}"],"stdin":"{text}"}.
 */
export const commandTtsConfigSchema = z.object({
  provider: z.literal('command'),
  command: z.string().min(1),
  args: z.array(z.string()).default([]),
  /** Text sent to stdin (placeholders allowed); omit when the text is passed in args. */
  stdin: z.string().optional(),
  voices: z.record(z.string(), z.string()).default({}),
  extension: z.enum(['wav', 'mp3']).default('wav'),
  timeoutMs: z.number().int().positive().default(120_000),
});
export const ttsConfigSchema = z.discriminatedUnion('provider', [commandTtsConfigSchema]);
export type TtsConfig = z.infer<typeof ttsConfigSchema>;

function fill(template: string, req: TtsRequest): string {
  return template.replaceAll('{text}', req.text).replaceAll('{out}', req.outFile).replaceAll('{lang}', req.language).replaceAll('{voice}', req.voice ?? '');
}

export class CommandTtsProvider implements TtsProvider {
  readonly id = 'command';
  private readonly cfg: z.infer<typeof commandTtsConfigSchema>;
  constructor(cfg: z.infer<typeof commandTtsConfigSchema>) {
    this.cfg = cfg;
  }
  get extension(): string {
    return this.cfg.extension;
  }
  async synthesize(req: TtsRequest): Promise<void> {
    const voice = req.voice ?? this.cfg.voices[req.language];
    const r = { ...req, voice };
    const result = spawnSync(this.cfg.command, this.cfg.args.map((a) => fill(a, r)), {
      input: this.cfg.stdin ? fill(this.cfg.stdin, r) : undefined,
      encoding: 'utf8',
      timeout: this.cfg.timeoutMs,
      windowsHide: true,
    });
    if (result.error) throw new ReelsError('tts.failed', `TTS command failed to start: ${result.error.message}`);
    if (result.status !== 0) throw new ReelsError('tts.failed', `TTS command exited with ${result.status}: ${result.stderr}`);
    if (!existsSync(req.outFile)) throw new ReelsError('tts.no-output', `TTS command did not create ${req.outFile}`);
  }
}

/** Loads the TTS provider from <cwd>/.reels/tts.json or ~/.reels/tts.json; null when none. */
export function loadTtsProvider(cwd: string = process.cwd(), env: NodeJS.ProcessEnv = process.env): CommandTtsProvider | null {
  for (const file of [join(cwd, '.reels', 'tts.json'), join(reelsHome(env), 'tts.json')]) {
    if (!existsSync(file)) continue;
    const cfg = ttsConfigSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
    return new CommandTtsProvider(cfg);
  }
  return null;
}

export function voiceoverDir(projectDir: string, language: string): string {
  const dir = join(projectDir, 'assets', 'voiceover', language);
  mkdirSync(dir, { recursive: true });
  return dir;
}
