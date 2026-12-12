import { describe, expect, it } from 'vitest';
import { recordingSchema } from '../../plugins/reels/schemas/src/index.ts';
import { DENIED_URL, isRiskyTarget, RISKY_ACTION } from '../../plugins/reels/recorder/src/safety.ts';
import { recordingHash, videoSize } from '../../plugins/reels/recorder/src/record.ts';
import { checkDependencies, parseVersion, versionAtLeast } from '../../plugins/reels/core/src/doctor.ts';
import { findBinary, parseRate } from '../../plugins/reels/core/src/ffmpeg.ts';

describe('recording configuration', () => {
  it('parses a 3D configurator recording', () => {
    const r = recordingSchema.parse({
      id: 'cfg',
      url: 'http://localhost:5173',
      readiness: { webgl: { selector: '#c' }, expression: 'window.ready' },
      actions: [
        { action: 'orbit', degrees: 90 },
        { action: 'click', target: { selector: '[data-material=oak]' } },
        { action: 'drag', from: { selector: '#w' }, to: { dx: 100, dy: 0 } },
        { action: 'wheel', deltaY: -300 },
        { action: 'scroll', by: 500 },
        { action: 'fill', selector: '#q', value: 'Szafa' },
      ],
    });
    expect(r.actions).toHaveLength(6);
    expect(r.readiness.webgl).toMatchObject({ selector: '#c', stableFrames: 4 });
    expect(r.actions[0]).toMatchObject({ action: 'orbit', selector: 'canvas', pixelsPerDegree: 2.5, pauseAfter: 400 });
  });

  it('rejects unknown actions and bad viewports', () => {
    expect(recordingSchema.safeParse({ id: 'x', url: 'u', actions: [{ action: 'teleport' }] }).success).toBe(false);
    expect(recordingSchema.safeParse({ id: 'x', url: 'u', viewport: { width: 10, height: 10 } }).success).toBe(false);
  });

  it('hashes configurations deterministically (recording cache)', () => {
    const a = recordingSchema.parse({ id: 'x', url: 'http://a' });
    const b = recordingSchema.parse({ id: 'x', url: 'http://a' });
    const c = recordingSchema.parse({ id: 'x', url: 'http://b' });
    expect(recordingHash(a)).toBe(recordingHash(b));
    expect(recordingHash(a)).not.toBe(recordingHash(c));
  });

  it('caps the capture size and keeps it even', () => {
    const cfg = recordingSchema.parse({ id: 'x', url: 'u' });
    expect(videoSize(cfg, { width: 430, height: 932 }, 2)).toEqual({ width: 860, height: 1864 });
    const big = videoSize(cfg, { width: 1920, height: 1080 }, 2);
    expect(Math.max(big.width, big.height)).toBeLessThanOrEqual(2400);
    expect(big.width % 2 + big.height % 2).toBe(0);
  });
});

describe('recording safety', () => {
  it('recognizes irreversible actions in English, Polish and German', () => {
    for (const t of ['Buy now', 'Place order', 'Zamów i zapłać', 'Kup teraz', 'Usuń konto', 'Jetzt kaufen', 'Zahlungspflichtig bestellen', 'Löschen', 'Publish', 'Opublikuj', 'Send message', 'Wyślij']) {
      expect(RISKY_ACTION.test(t), t).toBe(true);
    }
    for (const t of ['Add shelf', 'Dodaj półkę', 'Open door', 'Otwórz drzwi', 'Breite ändern', 'Next', 'Oak']) {
      expect(RISKY_ACTION.test(t), t).toBe(false);
    }
  });

  it('refuses submit buttons of checkout and contact forms', () => {
    expect(isRiskyTarget({ text: 'Continue', isSubmit: true, formAction: '/checkout/step-2' })).toMatch(/submits a form/);
    expect(isRiskyTarget({ text: 'Continue', isSubmit: true, formAction: '/configurator/save-view' })).toBeNull();
    expect(isRiskyTarget({ text: 'Rotate', isSubmit: false, formAction: '' })).toBeNull();
  });

  it('denies payment and checkout URLs', () => {
    for (const u of ['https://shop.example/checkout', 'https://api.stripe.com/v1/payment_intents', 'https://www.paypal.com/x', 'https://shop.example/wp-json/wc/store/v1/checkout']) {
      expect(DENIED_URL.test(u), u).toBe(true);
    }
    expect(DENIED_URL.test('https://shop.example/product/szafa')).toBe(false);
  });
});

describe('dependency detection', () => {
  it('compares versions', () => {
    expect(parseVersion('v22.18.0')).toEqual([22, 18, 0]);
    expect(versionAtLeast('v24.1.0', [22, 18, 0])).toBe(true);
    expect(versionAtLeast('22.17.9', [22, 18, 0])).toBe(false);
    expect(versionAtLeast('22.18.0', [22, 18, 0])).toBe(true);
  });

  it('parses frame rates', () => {
    expect(parseRate('30/1')).toBe(30);
    expect(parseRate('30000/1001')).toBeCloseTo(29.97, 2);
    expect(parseRate('0/0')).toBeNull();
    expect(parseRate(undefined)).toBeNull();
  });

  it('finds FFmpeg and FFprobe (system or bundled with Remotion)', () => {
    const ff = findBinary('ffmpeg');
    const fp = findBinary('ffprobe');
    expect(ff?.version).toBeTruthy();
    expect(fp?.version).toBeTruthy();
  });

  it('honours an explicit override and reports a broken one', () => {
    expect(findBinary('ffprobe', { REELS_FFPROBE: '/definitely/missing/ffprobe', REELS_PREFER_BUNDLED_FFMPEG: '0' } as NodeJS.ProcessEnv)).not.toBeNull();
  });

  it('reports Node and npm status', async () => {
    const deps = await checkDependencies();
    const node = deps.find((d) => d.id === 'node')!;
    expect(node.ok).toBe(true);
    expect(deps.find((d) => d.id === 'npm')!.ok).toBe(true);
    expect(deps.every((d) => typeof d.detail === 'string')).toBe(true);
  });
});
