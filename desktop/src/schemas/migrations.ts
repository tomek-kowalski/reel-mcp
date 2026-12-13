import { CURRENT_SCHEMA_VERSION } from './video-config.ts';

/**
 * Schema migrations for project.json.
 *
 * Every migration upgrades a raw (unvalidated) document by exactly one version. To add
 * version N+1: bump CURRENT_SCHEMA_VERSION, write `migrations[N] = (doc) => ...` that returns
 * a version N+1 document, and add a fixture test in tests/unit/migrations.test.ts.
 */
type RawDoc = Record<string, unknown>;
type Migration = { description: string; up: (doc: RawDoc) => RawDoc };

function isRecord(v: unknown): v is RawDoc {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Version 0 is the unversioned draft format used before the schema was introduced:
 * `lang`, `brand`, `resolution: {width, height}`, top-level `fps` and scenes with
 * `durationInSeconds` / `kind`.
 */
const migrations: Record<number, Migration> = {
  0: {
    description: 'v0 → v1: rename lang/brand/kind/durationInSeconds, move resolution and fps into format',
    up: (doc) => {
      const out: RawDoc = { ...doc };
      if (out.lang !== undefined && out.language === undefined) out.language = out.lang;
      delete out.lang;
      if (out.brand !== undefined && out.brandProfile === undefined) out.brandProfile = out.brand;
      delete out.brand;
      const resolution = isRecord(out.resolution) ? out.resolution : {};
      const format = isRecord(out.format) ? { ...out.format } : {};
      if (resolution.width !== undefined) format.width = resolution.width;
      if (resolution.height !== undefined) format.height = resolution.height;
      if (out.fps !== undefined) format.fps = out.fps;
      delete out.resolution;
      delete out.fps;
      if (Object.keys(format).length > 0) out.format = format;
      if (typeof out.platform === 'string' && out.platforms === undefined) out.platforms = [out.platform];
      delete out.platform;
      if (Array.isArray(out.scenes)) {
        out.scenes = out.scenes.map((s: unknown, i: number) => {
          if (!isRecord(s)) return s;
          const scene: RawDoc = { ...s };
          if (scene.kind !== undefined && scene.type === undefined) scene.type = scene.kind;
          delete scene.kind;
          if (scene.durationInSeconds !== undefined && scene.duration === undefined) scene.duration = scene.durationInSeconds;
          delete scene.durationInSeconds;
          if (scene.id === undefined) scene.id = `scene-${i + 1}`;
          if (scene.props === undefined) scene.props = {};
          return scene;
        });
      }
      out.schemaVersion = 1;
      return out;
    },
  },
};

export interface MigrationResult {
  doc: RawDoc;
  fromVersion: number;
  toVersion: number;
  applied: string[];
}

export class SchemaVersionError extends Error {}

export function detectSchemaVersion(doc: unknown): number {
  if (!isRecord(doc)) throw new SchemaVersionError('project.json must contain a JSON object');
  const v = doc.schemaVersion;
  if (v === undefined) return 0;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) {
    throw new SchemaVersionError(`Invalid schemaVersion ${JSON.stringify(v)}`);
  }
  return v;
}

export function migrateToLatest(input: unknown): MigrationResult {
  const fromVersion = detectSchemaVersion(input);
  if (fromVersion > CURRENT_SCHEMA_VERSION) {
    throw new SchemaVersionError(
      `project.json uses schemaVersion ${fromVersion}, but this plugin supports up to ${CURRENT_SCHEMA_VERSION}. Update the reels plugin.`,
    );
  }
  let doc = { ...(input as RawDoc) };
  const applied: string[] = [];
  for (let v = fromVersion; v < CURRENT_SCHEMA_VERSION; v++) {
    const m = migrations[v];
    if (!m) throw new SchemaVersionError(`No migration from schemaVersion ${v}`);
    doc = m.up(doc);
    applied.push(m.description);
  }
  return { doc, fromVersion, toVersion: CURRENT_SCHEMA_VERSION, applied };
}
