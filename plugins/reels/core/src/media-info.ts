import type { MediaInfo, VideoConfig } from '../../schemas/src/index.ts';
import { collectAssetRefs, resolveRef } from './assets.ts';
import { ffprobe, parseRate } from './ffmpeg.ts';
import { type Report } from './report.ts';

/** Probes every local video/audio asset; returns info keyed by public path. */
export async function probeProjectMedia(config: VideoConfig, projectDir: string, report?: Report): Promise<Record<string, MediaInfo>> {
  const out: Record<string, MediaInfo> = {};
  const seen = new Set<string>();
  for (const { ref } of collectAssetRefs(config)) {
    const a = resolveRef(ref, projectDir, config.assets);
    if (!a.file || seen.has(a.publicPath) || (a.kind !== 'video' && a.kind !== 'audio')) continue;
    seen.add(a.publicPath);
    try {
      const p = await ffprobe(a.file);
      const v = p.streams.find((s) => s.codec_type === 'video');
      const au = p.streams.find((s) => s.codec_type === 'audio');
      const d = Number(p.format.duration ?? v?.duration ?? au?.duration);
      out[a.publicPath] = {
        durationSeconds: Number.isFinite(d) ? d : null,
        width: v?.width ?? null,
        height: v?.height ?? null,
        hasAudio: Boolean(au),
        hasVideo: Boolean(v),
      };
      if (a.kind === 'video' && !v) report?.error('media.no-video', `"${ref}" has no video stream`);
      if (v && parseRate(v.avg_frame_rate) === null) report?.warn('media.fps-unknown', `Frame rate of "${ref}" could not be read`);
    } catch (e) {
      report?.error('media.invalid', `Cannot read "${ref}": ${(e as Error).message}`);
    }
  }
  return out;
}
