import type { SceneTiming, Transition, VideoConfig } from '../schemas/index.ts';
import { Report } from '../validation/report.ts';

export function secondsToFrames(seconds: number, fps: number): number {
  return Math.round(seconds * fps);
}

export interface TimelinePlan {
  timings: SceneTiming[];
  transitions: Array<Transition | null>;
  durationInFrames: number;
  durationSeconds: number;
}

/** The transition that leads out of scene i (none after the last scene). */
export function transitionAfter(config: Pick<VideoConfig, 'scenes' | 'transition'>, i: number): Transition | null {
  if (i >= config.scenes.length - 1) return null;
  const t = config.scenes[i]?.transition ?? config.transition ?? null;
  if (!t || t.type === 'none' || t.duration <= 0) return null;
  return t;
}

/**
 * Computes scene start frames. Transitions overlap adjacent scenes, so the total length is
 * sum(scene durations) - sum(transition durations), matching @remotion/transitions'
 * TransitionSeries.
 */
export function planTimeline(config: Pick<VideoConfig, 'scenes' | 'transition' | 'format'>): TimelinePlan {
  const fps = config.format.fps;
  const timings: SceneTiming[] = [];
  const transitions: Array<Transition | null> = [];
  let cursor = 0;
  config.scenes.forEach((scene, index) => {
    const durationInFrames = Math.max(1, secondsToFrames(scene.duration, fps));
    const t = transitionAfter(config, index);
    const transitionOutFrames = t ? secondsToFrames(t.duration, fps) : 0;
    timings.push({ id: scene.id, index, from: cursor, durationInFrames, transitionOutFrames });
    transitions.push(t);
    cursor += durationInFrames - transitionOutFrames;
  });
  const last = timings[timings.length - 1];
  const durationInFrames = last ? last.from + last.durationInFrames : 0;
  return { timings, transitions, durationInFrames, durationSeconds: durationInFrames / fps };
}

/** Validates scene timing and transition overlap. */
export function validateTimeline(config: Pick<VideoConfig, 'scenes' | 'transition' | 'format'>, report: Report = new Report()): Report {
  const fps = config.format.fps;
  const ids = new Set<string>();
  config.scenes.forEach((scene, i) => {
    if (ids.has(scene.id)) report.error('scene.duplicate-id', `Scene id "${scene.id}" is used more than once`, `scenes[${i}].id`);
    ids.add(scene.id);
    const frames = secondsToFrames(scene.duration, fps);
    if (Math.abs(frames / fps - scene.duration) > 1e-6) {
      report.recommend('scene.fractional-frames', `Scene "${scene.id}" lasts ${scene.duration}s, which is not a whole number of frames at ${fps} fps; it is rounded to ${frames} frames`, `scenes[${i}].duration`);
    }
    if (scene.duration < 1) report.warn('scene.too-short', `Scene "${scene.id}" lasts ${scene.duration}s; viewers can hardly read anything in under 1 s`, `scenes[${i}].duration`);
  });
  for (let i = 0; i < config.scenes.length - 1; i++) {
    const t = transitionAfter(config, i);
    if (!t) continue;
    const a = config.scenes[i]!;
    const b = config.scenes[i + 1]!;
    const tf = secondsToFrames(t.duration, fps);
    const af = secondsToFrames(a.duration, fps);
    const bf = secondsToFrames(b.duration, fps);
    if (tf >= af || tf >= bf) {
      report.error(
        'transition.too-long',
        `Transition between "${a.id}" and "${b.id}" (${t.duration}s) must be shorter than both scenes (${a.duration}s, ${b.duration}s)`,
        `scenes[${i}].transition`,
      );
    } else if (tf > Math.min(af, bf) / 2) {
      report.warn('transition.long', `Transition between "${a.id}" and "${b.id}" covers more than half of a scene`, `scenes[${i}].transition`);
    }
  }
  // A transition must not overlap the next transition (scene shorter than in+out transitions).
  for (let i = 1; i < config.scenes.length - 1; i++) {
    const tin = transitionAfter(config, i - 1);
    const tout = transitionAfter(config, i);
    if (!tin || !tout) continue;
    const scene = config.scenes[i]!;
    const total = secondsToFrames(tin.duration, fps) + secondsToFrames(tout.duration, fps);
    if (total >= secondsToFrames(scene.duration, fps)) {
      report.error('transition.overlap', `Scene "${scene.id}" is shorter than its incoming and outgoing transitions combined`, `scenes[${i}]`);
    }
  }
  return report;
}

/**
 * Rescales scene durations so the timeline lasts `targetSeconds`, keeping each scene at least
 * `minSceneSeconds` and preserving transitions. Returns new durations (seconds, 2 decimals).
 */
export function fitDurations(
  config: Pick<VideoConfig, 'scenes' | 'transition' | 'format'>,
  targetSeconds: number,
  minSceneSeconds = 1,
): number[] {
  const fps = config.format.fps;
  // Transitions are rounded to whole frames when rendered; use the same rounding here.
  const overlap = config.scenes.reduce((sum, _s, i) => {
    const t = transitionAfter(config, i);
    return sum + (t ? secondsToFrames(t.duration, fps) / fps : 0);
  }, 0);
  const targetSum = targetSeconds + overlap;
  const durations = config.scenes.map((s) => s.duration);
  const fixed = new Set<number>();
  for (let iter = 0; iter < durations.length + 1; iter++) {
    const flexibleSum = durations.reduce((s, d, i) => (fixed.has(i) ? s : s + d), 0);
    const fixedSum = durations.reduce((s, d, i) => (fixed.has(i) ? s + d : s), 0);
    const factor = (targetSum - fixedSum) / flexibleSum;
    let changed = false;
    durations.forEach((d, i) => {
      if (fixed.has(i)) return;
      const next = d * factor;
      if (next < minSceneSeconds) {
        durations[i] = minSceneSeconds;
        fixed.add(i);
        changed = true;
      } else durations[i] = next;
    });
    if (!changed) break;
  }
  // Round to whole frames, then put the rounding remainder on the longest scene.
  const frames = durations.map((d) => Math.round(d * fps));
  const wanted = Math.round(targetSum * fps);
  const diff = wanted - frames.reduce((a, b) => a + b, 0);
  if (diff !== 0) {
    const longest = frames.indexOf(Math.max(...frames));
    frames[longest] = frames[longest]! + diff;
  }
  return frames.map((f) => Math.round((f / fps) * 1000) / 1000);
}
