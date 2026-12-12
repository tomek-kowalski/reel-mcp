import { describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, migrateToLatest, SchemaVersionError, videoConfigSchema } from '../../plugins/reels/schemas/src/index.ts';
import { fitDurations, planTimeline, secondsToFrames, validateTimeline } from '../../plugins/reels/core/src/timing.ts';
import { minimalProject } from '../helpers.ts';

describe('schema migrations', () => {
  it('migrates an unversioned v0 document to the current version', () => {
    const v0 = {
      id: 'old',
      lang: 'de',
      brand: 'demo-studio',
      resolution: { width: 1080, height: 1920 },
      fps: 25,
      platform: 'instagram',
      scenes: [{ kind: 'hook', durationInSeconds: 3, props: { text: 'Hallo' } }],
    };
    const r = migrateToLatest(v0);
    expect(r.fromVersion).toBe(0);
    expect(r.toVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(r.applied).toHaveLength(1);
    const c = videoConfigSchema.parse(r.doc);
    expect(c.language).toBe('de');
    expect(c.brandProfile).toBe('demo-studio');
    expect(c.format.fps).toBe(25);
    expect(c.platforms).toEqual(['instagram']);
    expect(c.scenes[0]).toMatchObject({ id: 'scene-1', type: 'hook', duration: 3 });
  });

  it('leaves current documents untouched', () => {
    const doc = minimalProject();
    const r = migrateToLatest(doc);
    expect(r.applied).toEqual([]);
    expect(r.doc).toEqual(doc);
  });

  it('refuses documents from a newer plugin and invalid versions', () => {
    expect(() => migrateToLatest({ ...minimalProject(), schemaVersion: 99 })).toThrow(SchemaVersionError);
    expect(() => migrateToLatest({ schemaVersion: 'one' })).toThrow(SchemaVersionError);
    expect(() => migrateToLatest([])).toThrow(SchemaVersionError);
  });
});

describe('timeline', () => {
  const cfg = (scenes: Array<{ duration: number; t?: number }>, fps = 30) =>
    videoConfigSchema.parse(
      minimalProject({
        format: { fps },
        scenes: scenes.map((s, i) => ({ id: `s${i}`, type: 'title', duration: s.duration, props: { title: 'x' }, ...(s.t ? { transition: { type: 'fade', duration: s.t } } : {}) })),
      }),
    );

  it('subtracts transition overlap from the total duration', () => {
    const plan = planTimeline(cfg([{ duration: 3, t: 0.5 }, { duration: 5, t: 0.5 }, { duration: 4 }]));
    expect(plan.durationInFrames).toBe(90 + 150 + 120 - 15 - 15);
    expect(plan.timings.map((t) => t.from)).toEqual([0, 75, 210]);
    expect(plan.timings[0]!.transitionOutFrames).toBe(15);
    expect(plan.transitions[2]).toBeNull();
  });

  it('ignores a transition on the last scene', () => {
    const plan = planTimeline(cfg([{ duration: 2 }, { duration: 2, t: 1 }]));
    expect(plan.durationInFrames).toBe(120);
  });

  it('reports transitions longer than their scenes and overlapping transitions', () => {
    const tooLong = validateTimeline(cfg([{ duration: 1, t: 1 }, { duration: 3 }]));
    expect(tooLong.errors.map((e) => e.code)).toContain('transition.too-long');
    const overlap = validateTimeline(cfg([{ duration: 3, t: 0.9 }, { duration: 1.5, t: 0.9 }, { duration: 3 }]));
    expect(overlap.errors.map((e) => e.code)).toContain('transition.overlap');
  });

  it('reports duplicate scene ids and very short scenes', () => {
    const c = cfg([{ duration: 0.6 }, { duration: 2 }]);
    c.scenes[1]!.id = c.scenes[0]!.id;
    const r = validateTimeline(c);
    expect(r.errors.map((e) => e.code)).toContain('scene.duplicate-id');
    expect(r.warnings.map((e) => e.code)).toContain('scene.too-short');
  });

  it('rounds to whole frames', () => {
    expect(secondsToFrames(1.01, 30)).toBe(30);
    expect(secondsToFrames(2.5, 24)).toBe(60);
  });

  it('fits scene durations to a target length exactly, respecting a minimum', () => {
    const c = cfg([{ duration: 3, t: 0.5 }, { duration: 12, t: 0.5 }, { duration: 7 }, { duration: 3 }]);
    const d = fitDurations(c, 15, 1.5);
    const fitted = { ...c, scenes: c.scenes.map((s, i) => ({ ...s, duration: d[i]! })) };
    expect(planTimeline(fitted).durationSeconds).toBeCloseTo(15, 5);
    expect(Math.min(...d)).toBeGreaterThanOrEqual(1.5 - 1e-9);
  });
});
