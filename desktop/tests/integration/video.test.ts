import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { closeSharedBrowser } from '../../src/deps/browser.ts';
import { ffprobe } from '../../src/validation/ffmpeg.ts';
import { analyzeAudio, frameAt } from '../../src/validation/media-analysis.ts';
import { makeVideoFixtures, type ClipFixture } from '../fixtures/make-videos.ts';
import { cleanup, connect, ROOT, tempDir, text, type Connected } from '../helpers.ts';

/**
 * Real footage end to end: phone/camera clips in different containers, codecs, orientations, frame
 * rates and with or without sound → import → automatic edit → render → FFprobe → frame inspection
 * proving every clip actually appears in the final reel. No mocks.
 */
let work: string;
let conn: Connected;
let clips: Record<string, ClipFixture>;
const hashes = new Map<string, string>();
const photosDir = join(ROOT, 'examples', 'demo-photos');
const sha = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex');
const sc = <T,>(r: unknown) => (r as { structuredContent: T }).structuredContent;

async function waitReady(reelId: string): Promise<string> {
  for (let i = 0; i < 500; i++) {
    const s = text((await conn.client.callTool({ name: 'reel_status', arguments: { reelId } })) as never);
    if (!/being created/.test(s)) return s;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error('timeout');
}

/** Share of pixels close to a marker colour in a frame of the rendered reel. */
async function colorShare(video: string, t: number, color: [number, number, number]): Promise<number> {
  const img = await frameAt(video, t, 270);
  let hit = 0;
  for (let i = 0; i < img.width * img.height; i++) {
    const d = Math.abs(img.data[i * 4]! - color[0]) + Math.abs(img.data[i * 4 + 1]! - color[1]) + Math.abs(img.data[i * 4 + 2]! - color[2]);
    if (d < 70) hit++;
  }
  return hit / (img.width * img.height);
}

beforeAll(async () => {
  work = tempDir('claude-reels-video-');
  clips = await makeVideoFixtures(join(work, 'Moje filmy'));
  for (const c of Object.values(clips)) hashes.set(c.file, sha(c.file));
  conn = await connect({ CLAUDE_REELS_DATA: join(work, 'data'), CLAUDE_REELS_OUTPUT: join(work, 'videos'), CLAUDE_REELS_TEST_NO_OPEN: '1', CLAUDE_REELS_TEST_FOLDER: join(work, 'Moje filmy') });
}, 900_000);

afterAll(async () => {
  await conn?.close();
  await closeSharedBrowser();
  if (work) cleanup(work);
});

describe('user video footage', () => {
  const ids: Record<string, string> = {};
  let photoIds: string[] = [];

  it('imports a whole folder of clips: inspects codecs, rotation, frame rate and sound', async () => {
    const r = await conn.client.callTool({ name: 'add_media', arguments: { folder: true, language: 'pl' } }, { timeout: 900_000 });
    const s = sc<{ assets: Array<{ id: string; name: string; kind: string }>; problems: string[] }>(r);
    expect(s.problems).toEqual([]);
    expect(s.assets.map((a) => a.kind)).toEqual(['video', 'video', 'video', 'video', 'video']);
    for (const [key, c] of Object.entries(clips)) ids[key] = s.assets.find((a) => c.file.endsWith(a.name))!.id;
    const meta = (key: string) => JSON.parse(readFileSync(join(work, 'data', 'assets', ids[key]!, 'meta.json'), 'utf8')) as { file: string; width: number; height: number; video: { codec: string; rotation: number; normalized: boolean; variableFrameRate: boolean; analysis: { hasAudio: boolean; soundRatio: number; silences: unknown[] }; keyframes: unknown[] } };
    // Phone clip: HEVC with rotation → normalized to an upright 1080×1920 H.264 copy.
    expect(meta('phone').video).toMatchObject({ codec: 'hevc', normalized: true });
    expect(Math.abs(meta('phone').video.rotation)).toBe(90);
    expect([meta('phone').width, meta('phone').height]).toEqual([1080, 1920]);
    // Already compatible H.264 MP4: the original file is used as it is (no copy).
    expect(meta('horizontal').video.normalized).toBe(false);
    expect(meta('horizontal').file).toBe(clips.horizontal!.file);
    expect(meta('horizontal').video.analysis.hasAudio).toBe(true);
    expect(meta('horizontal').video.analysis.silences.length).toBeGreaterThan(0);
    expect(meta('vfr').video.variableFrameRate).toBe(true);
    expect(meta('avi').video.codec).toBe('mjpeg');
    expect(meta('square').video.analysis.hasAudio).toBe(true);
    expect(meta('avi').video.keyframes.length).toBeGreaterThan(0);
    // Claude gets frames of the videos to look at, with their times.
    expect((r as { content: Array<{ type: string }> }).content.filter((c) => c.type === 'image').length).toBeGreaterThanOrEqual(5);
    expect(text(r as never)).toMatch(/suggested fragments/);
    photoIds = [...text((await conn.client.callTool({ name: 'add_media', arguments: { paths: readdirSync(photosDir).slice(0, 5).map((f) => join(photosDir, f)) } }, { timeout: 600_000 })) as never).matchAll(/(a[0-9a-f]{10}):/g)].map((m) => m[1]!);
    expect(photoIds).toHaveLength(5);
  });

  it('edits mixed footage and photos into a reel where every clip appears, keeping original sound', async () => {
    const r = await conn.client.callTool(
      {
        name: 'create_reel',
        arguments: {
          instruction: 'Przygotuj rolkę na Facebooka i Instagrama z tych filmów i pięciu zdjęć.',
          title: 'Filmy i zdjecia',
          subject: 'Nowe meble',
          headline: 'Nowe meble w akcji',
          keyPoints: ['Prawdziwe nagrania', 'Cztery wykończenia'],
          callToAction: 'Zapytaj o ofertę',
          clips: [ids.horizontal, ids.phone, ids.square, ids.avi, ids.vfr],
          photos: photoIds,
          music: 'upbeat',
          targetSeconds: 28,
          facebookDescription: 'Nowe meble w akcji.',
          instagramDescription: 'Nowe meble w akcji.',
        },
      },
      { timeout: 900_000 },
    );
    const reelId = sc<{ reelId: string }>(r).reelId;
    const status = await waitReady(reelId);
    expect(status).toContain('Quality check: passed');
    const video = join(work, 'videos', 'filmy-i-zdjecia', 'filmy-i-zdjecia.mp4');
    const p = await ffprobe(video);
    const v = p.streams.find((s) => s.codec_type === 'video')!;
    expect([v.codec_name, v.width, v.height, v.pix_fmt, v.avg_frame_rate]).toEqual(['h264', 1080, 1920, 'yuv420p', '30/1']);
    expect(p.streams.some((s) => s.codec_type === 'audio' && s.codec_name === 'aac')).toBe(true);

    // Every clip is visible in the rendered output at its scene.
    const cfg = JSON.parse(readFileSync(join(work, 'data', 'jobs', reelId, 'v1', 'config.json'), 'utf8')) as { scenes: Array<{ id: string; type: string; duration: number; transition?: { duration: number }; props: { source?: string; muted?: boolean; framing?: string } }> };
    let t = 0;
    const found: Record<string, number> = {};
    for (const s of cfg.scenes) {
      if (s.type === 'video-clip') {
        const key = Object.keys(ids).find((k) => s.props.source === `assets/${ids[k]}.mp4`)!;
        const share = await colorShare(video, t + s.duration / 2, clips[key]!.color);
        found[key] = Math.max(found[key] ?? 0, share);
      }
      t += s.duration - (s.transition?.duration ?? 0);
    }
    for (const key of Object.keys(clips)) expect(found[key], `clip ${key} visible`).toBeGreaterThan(0.05);
    // Horizontal footage is framed for vertical without stretching; the clip with sound keeps it.
    const horizontal = cfg.scenes.find((s) => s.props.source === `assets/${ids.horizontal}.mp4`)!;
    expect(['blur', 'brand', 'pan', 'cover']).toContain(horizontal.props.framing);
    expect(horizontal.props.muted).toBe(false);
    expect(cfg.scenes.find((s) => s.props.source === `assets/${ids.phone}.mp4`)!.props.framing).toBe('cover');
  });

  it('makes a clip-only reel with the original sound and no music', async () => {
    const r = await conn.client.callTool(
      { name: 'create_reel', arguments: { instruction: 'Rolka z jednego filmu.', title: 'Jeden film', subject: 'Meble', headline: 'Zobacz nasze meble', callToAction: 'Napisz do nas', clips: [{ id: ids.horizontal, keepAudio: true }], music: 'none', targetSeconds: 10, facebookDescription: 'x', instagramDescription: 'x' } },
      { timeout: 900_000 },
    );
    const status = await waitReady(sc<{ reelId: string }>(r).reelId);
    expect(status).toContain('Quality check: passed');
    const video = join(work, 'videos', 'jeden-film', 'jeden-film.mp4');
    const st = await analyzeAudio(video);
    expect(st.peakDb).toBeGreaterThan(-25); // the clip's own tone is audible
    expect(await colorShare(video, 5, clips.horizontal!.color)).toBeGreaterThan(0.05);
  });

  it('never modifies the original video files', () => {
    for (const [file, hash] of hashes) expect(sha(file), file).toBe(hash);
  });
});
