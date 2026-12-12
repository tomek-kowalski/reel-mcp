import { existsSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { basename } from 'node:path';
import { join } from 'node:path';
import { videoConfigSchema, type VideoConfig } from '../../schemas/src/index.ts';
import { listHistory, parseProject, readProjectRaw, saveProject } from './project.ts';
import { ReelsError } from './report.ts';
import { fitDurations, planTimeline } from './timing.ts';

/**
 * Structured edits of project.json. They operate on the stored document (not on the parsed
 * config with defaults filled in), keep recordings and assets untouched, and save a backup of
 * the previous version in history/.
 */
export type RevisionOp =
  | { op: 'set-duration'; scene: string; seconds: number }
  | { op: 'fit-duration'; seconds: number; minSceneSeconds?: number }
  | { op: 'remove-scene'; scene: string }
  | { op: 'move-scene'; scene: string; to: number }
  | { op: 'duplicate-scene'; scene: string; as: string }
  | { op: 'add-scene'; scene: Record<string, unknown>; after?: string }
  | { op: 'set'; path: string; value: unknown }
  | { op: 'set-text'; scene: string; key: string; language: string; value: string }
  | { op: 'set-background'; scene: string | 'all' | 'default'; background: Record<string, unknown> }
  | { op: 'set-energy'; energy: 'calm' | 'balanced' | 'dynamic' }
  | { op: 'set-languages'; languages: string[]; default?: string }
  | { op: 'set-transition'; scene: string | 'default'; transition: Record<string, unknown> | null };

type Doc = Record<string, unknown> & { scenes: Array<Record<string, unknown>> };

function sceneIndex(doc: Doc, id: string): number {
  const i = doc.scenes.findIndex((s) => s.id === id);
  if (i === -1) throw new ReelsError('revise.scene', `Scene "${id}" not found (scenes: ${doc.scenes.map((s) => s.id).join(', ')})`);
  return i;
}

/** Resolves "scenes.<id>.props.text" or "scenes[2].props.text" to a container and key. */
function resolvePath(doc: Doc, path: string): { parent: Record<string, unknown> | unknown[]; key: string | number } {
  const parts: Array<string | number> = [];
  for (const seg of path.split('.')) {
    const m = /^([^[\]]+)?((?:\[\d+\])*)$/.exec(seg);
    if (!m) throw new ReelsError('revise.path', `Invalid path segment "${seg}"`);
    if (m[1]) parts.push(m[1]);
    for (const idx of m[2]!.matchAll(/\[(\d+)\]/g)) parts.push(Number(idx[1]));
  }
  if (parts[0] === 'scenes' && typeof parts[1] === 'string') parts[1] = sceneIndex(doc, parts[1]);
  let cur: unknown = doc;
  for (const p of parts.slice(0, -1)) {
    const next = (cur as Record<string | number, unknown>)[p];
    if (next === undefined || next === null) {
      (cur as Record<string | number, unknown>)[p] = {};
    }
    cur = (cur as Record<string | number, unknown>)[p];
  }
  return { parent: cur as Record<string, unknown>, key: parts[parts.length - 1]! };
}

export function applyOp(input: Doc, op: RevisionOp): { doc: Doc; summary: string } {
  const doc = structuredClone(input) as Doc;
  switch (op.op) {
    case 'set-duration': {
      doc.scenes[sceneIndex(doc, op.scene)]!.duration = op.seconds;
      return { doc, summary: `Scene "${op.scene}" now lasts ${op.seconds}s` };
    }
    case 'fit-duration': {
      const parsed = videoConfigSchema.parse(doc);
      const durations = fitDurations(parsed, op.seconds, op.minSceneSeconds ?? 1);
      durations.forEach((d, i) => (doc.scenes[i]!.duration = d));
      return { doc, summary: `Scene durations rescaled to a ${op.seconds}s video: ${durations.join(', ')}` };
    }
    case 'remove-scene': {
      if (doc.scenes.length <= 1) throw new ReelsError('revise.last-scene', 'Cannot remove the only scene');
      doc.scenes.splice(sceneIndex(doc, op.scene), 1);
      return { doc, summary: `Removed scene "${op.scene}"` };
    }
    case 'move-scene': {
      const i = sceneIndex(doc, op.scene);
      const [s] = doc.scenes.splice(i, 1);
      doc.scenes.splice(Math.max(0, Math.min(doc.scenes.length, op.to)), 0, s!);
      return { doc, summary: `Moved "${op.scene}" to position ${op.to + 1}` };
    }
    case 'duplicate-scene': {
      const i = sceneIndex(doc, op.scene);
      if (doc.scenes.some((s) => s.id === op.as)) throw new ReelsError('revise.duplicate', `Scene id "${op.as}" already exists`);
      doc.scenes.splice(i + 1, 0, { ...structuredClone(doc.scenes[i]!), id: op.as });
      return { doc, summary: `Duplicated "${op.scene}" as "${op.as}"` };
    }
    case 'add-scene': {
      const at = op.after ? sceneIndex(doc, op.after) + 1 : doc.scenes.length;
      if (doc.scenes.some((s) => s.id === op.scene.id)) throw new ReelsError('revise.duplicate', `Scene id "${String(op.scene.id)}" already exists`);
      doc.scenes.splice(at, 0, op.scene);
      return { doc, summary: `Added ${String(op.scene.type)} scene "${String(op.scene.id)}" at position ${at + 1}` };
    }
    case 'set': {
      const { parent, key } = resolvePath(doc, op.path);
      if (op.value === null) {
        if (Array.isArray(parent)) parent.splice(key as number, 1);
        else delete (parent as Record<string, unknown>)[key as string];
      } else (parent as Record<string | number, unknown>)[key] = op.value;
      return { doc, summary: `Set ${op.path}` };
    }
    case 'set-text': {
      const props = (doc.scenes[sceneIndex(doc, op.scene)]!.props ??= {}) as Record<string, unknown>;
      const current = props[op.key];
      const record: Record<string, string> = typeof current === 'string' ? { [String(doc.language)]: current } : { ...((current as Record<string, string>) ?? {}) };
      record[op.language] = op.value;
      props[op.key] = record;
      return { doc, summary: `Set ${op.scene}.${op.key} [${op.language}]` };
    }
    case 'set-background': {
      if (op.scene === 'default') doc.background = op.background;
      else if (op.scene === 'all') doc.scenes.forEach((s) => (s.background = op.background));
      else doc.scenes[sceneIndex(doc, op.scene)]!.background = op.background;
      return { doc, summary: `Background of ${op.scene} replaced` };
    }
    case 'set-energy': {
      doc.energy = op.energy;
      return { doc, summary: `Animation energy set to ${op.energy}` };
    }
    case 'set-languages': {
      doc.languages = op.languages;
      if (op.default) doc.language = op.default;
      return { doc, summary: `Languages: ${op.languages.join(', ')}` };
    }
    case 'set-transition': {
      if (op.scene === 'default') {
        if (op.transition) doc.transition = op.transition;
        else delete doc.transition;
      } else {
        const s = doc.scenes[sceneIndex(doc, op.scene)]!;
        if (op.transition) s.transition = op.transition;
        else delete s.transition;
      }
      return { doc, summary: `Transition of ${op.scene} updated` };
    }
  }
}

export interface RevisionResult {
  summaries: string[];
  backup: string | null;
  durationSeconds: number;
  /** Recordings referenced before and still referenced: kept as they are. */
  preservedRecordings: string[];
}

/** Applies ops atomically: all succeed and the result validates, or nothing is saved. */
export function revise(projectDir: string, ops: RevisionOp[]): RevisionResult {
  const { doc: start } = parseProject(readProjectRaw(projectDir));
  let doc = start as Doc;
  const summaries: string[] = [];
  for (const op of ops) {
    const r = applyOp(doc, op);
    doc = r.doc;
    summaries.push(r.summary);
  }
  const parsed = videoConfigSchema.safeParse(doc);
  if (!parsed.success) {
    throw new ReelsError('revise.invalid', `The revision would make project.json invalid:\n${parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n')}`);
  }
  const backup = saveProject(projectDir, doc, ops.map((o) => o.op).join('+'));
  const refs = (c: VideoConfig) => new Set(JSON.stringify(c.scenes).match(/recordings\/[A-Za-z0-9_-]+\.mp4/g) ?? []);
  const before = refs(videoConfigSchema.parse(start));
  const after = refs(parsed.data);
  return { summaries, backup, durationSeconds: planTimeline(parsed.data).durationSeconds, preservedRecordings: [...before].filter((r) => after.has(r)) };
}

/** Restores the most recent backup from history/. */
export function undo(projectDir: string): string {
  const history = listHistory(projectDir);
  const last = history[history.length - 1];
  if (!last) throw new ReelsError('revise.no-history', 'No earlier version in history/');
  const file = join(projectDir, 'history', last);
  if (!existsSync(file)) throw new ReelsError('revise.no-history', `Missing ${file}`);
  const backup = saveProject(projectDir, JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>, 'undone');
  // Keep the undone version (not listed as history), and drop the restored one so repeated undo walks back.
  if (backup) renameSync(backup, join(projectDir, 'history', basename(backup).replace(/^project\./, 'undone.')));
  rmSync(file);
  return last;
}
