import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { storyboardSchema } from '../../../schemas/src/index.ts';
import { selectedBrand } from '../brand-store.ts';
import { variantLanguages } from '../localize.ts';
import { enginePath, projectsDir, resolveProjectDir } from '../paths.ts';
import { ensureProjectDirs, formatZodIssues, loadProject, parseProject, readProjectRaw, saveProject } from '../project.ts';
import { ReelsError } from '../report.ts';
import { revise, undo, type RevisionOp } from '../revise.ts';
import { planTimeline } from '../timing.ts';
import { loadTtsProvider } from '../tts.ts';
import { validateConfig } from '../validate-config.ts';
import type { Cli } from './types.ts';

export function listTemplates(): Array<{ id: string; description: string }> {
  const dir = enginePath('templates');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({ id: f.replace(/\.json$/, ''), description: (JSON.parse(readFileSync(join(dir, f), 'utf8')) as { description: string }).description }));
}

export async function cmdInit(cli: Cli): Promise<void> {
  const id = cli.positionals[0];
  if (!id) throw new ReelsError('cli.usage', 'Usage: reels init <id> [--template product-demo] [--lang pl] [--languages pl,en,de] [--brand <id>] [--title "..."] [--dir <path>]');
  if (!/^[a-z0-9][a-z0-9-_]*$/.test(id)) throw new ReelsError('cli.id', 'Project id must use lowercase letters, digits, "-" and "_"');
  const dir = cli.str('dir') ? join(cli.cwd, cli.str('dir')!) : join(projectsDir(cli.cwd), id);
  if (existsSync(join(dir, 'project.json'))) throw new ReelsError('init.exists', `A project already exists in ${dir}`, 'Use "reels revise" to change it.');
  const templateId = cli.str('template') ?? 'product-demo';
  const templateFile = enginePath('templates', `${templateId}.json`);
  if (!existsSync(templateFile)) throw new ReelsError('init.template', `Unknown template "${templateId}"`, `Templates: ${listTemplates().map((t) => t.id).join(', ')}`);
  const template = JSON.parse(readFileSync(templateFile, 'utf8')) as { scenes: unknown[] };
  const language = cli.str('lang') ?? 'en';
  const languages = cli.str('languages')?.split(',').map((s) => s.trim()).filter(Boolean);
  const brand = cli.str('brand') ?? selectedBrand(cli.cwd) ?? undefined;
  const doc: Record<string, unknown> = {
    schemaVersion: 1,
    id,
    meta: { title: cli.str('title') ?? id, createdAt: new Date().toISOString(), sources: [] },
    language,
    ...(languages && languages.length > 0 ? { languages } : {}),
    platforms: (cli.str('platforms') ?? 'instagram,facebook').split(','),
    format: { width: 1080, height: 1920, fps: 30 },
    ...(brand ? { brandProfile: brand } : {}),
    recordings: [],
    scenes: template.scenes,
    captions: { enabled: true },
    social: {},
  };
  ensureProjectDirs(dir);
  writeFileSync(join(dir, 'project.json'), JSON.stringify(doc, null, 2) + '\n', 'utf8');
  writeFileSync(join(dir, '.gitignore'), '.cache/\noutput/\npreviews/\nrecordings/*.mp4\n', 'utf8');
  cli.out({ created: dir, template: templateId, language, languages: languages ?? [language], brand: brand ?? null, next: 'Fill the texts, add recordings, then run "reels validate-config".' }, `Created ${dir} from template "${templateId}". Fill the empty texts, then run: reels validate-config ${id}`);
}

export async function cmdValidateConfig(cli: Cli): Promise<void> {
  const dir = resolveProjectDir(cli.need(0, 'project'), cli.cwd);
  const r = validateConfig(dir, { cwd: cli.cwd, hasTts: loadTtsProvider(cli.cwd) !== null });
  const json = { project: dir, durationSeconds: r.durationSeconds, ...r.report.toJSON() };
  if (cli.flag('write')) writeFileSync(join(dir, 'previews', 'config-validation.json'), JSON.stringify(json, null, 2) + '\n');
  cli.out(json, formatReportText(json));
  if (r.report.errors.length > 0) cli.exitCode = 1;
}

export function formatReportText(json: Record<string, unknown>): string {
  const lines: string[] = [];
  const s = json.summary as Record<string, number>;
  lines.push(`Status: ${String(json.status).toUpperCase()}  (errors ${s.errors}, warnings ${s.warnings}, recommendations ${s.recommendations})`);
  for (const c of (json.checks as Array<{ status: string; label: string; detail?: string }>) ?? []) lines.push(`  [${c.status}] ${c.label}${c.detail ? ` — ${c.detail}` : ''}`);
  for (const [k, label] of [['errors', 'ERROR'], ['warnings', 'WARN'], ['recommendations', 'TIP']] as const) {
    for (const i of (json[k] as Array<{ message: string; path?: string }>) ?? []) lines.push(`  ${label}: ${i.path ? `${i.path}: ` : ''}${i.message}`);
  }
  if (json.durationSeconds !== undefined) lines.push(`Duration: ${Number(json.durationSeconds).toFixed(2)} s`);
  return lines.join('\n');
}

export async function cmdInfo(cli: Cli): Promise<void> {
  const dir = resolveProjectDir(cli.need(0, 'project'), cli.cwd);
  const { config } = loadProject(dir);
  const plan = planTimeline(config);
  const info = {
    project: dir,
    id: config.id,
    title: config.meta.title ?? null,
    languages: variantLanguages(config),
    platforms: config.platforms,
    brand: config.brandProfile ?? null,
    durationSeconds: plan.durationSeconds,
    scenes: config.scenes.map((s, i) => ({ id: s.id, type: s.type, duration: s.duration, startsAt: plan.timings[i]!.from / config.format.fps })),
    recordings: config.recordings.map((r) => ({ id: r.id, url: r.url, recorded: existsSync(join(dir, 'recordings', `${r.id}.mp4`)) })),
    outputs: existsSync(join(dir, 'output')) ? readdirSync(join(dir, 'output')) : [],
  };
  cli.out(info, [`${info.id} — ${info.durationSeconds.toFixed(2)} s, ${info.languages.join('/')}, brand ${info.brand ?? 'none'}`, ...info.scenes.map((s) => `  ${s.startsAt.toFixed(2).padStart(6)}s  ${s.id} (${s.type}, ${s.duration}s)`), ...info.recordings.map((r) => `  recording ${r.id}: ${r.recorded ? 'recorded' : 'not recorded'} — ${r.url}`)].join('\n'));
}

export async function cmdMigrate(cli: Cli): Promise<void> {
  const dir = resolveProjectDir(cli.need(0, 'project'), cli.cwd);
  const { doc, migrated } = parseProject(readProjectRaw(dir));
  if (migrated.length === 0) return cli.out({ migrated: [] }, 'project.json already uses the current schema.');
  saveProject(dir, doc, 'migrate');
  cli.out({ migrated }, `Migrated:\n${migrated.map((m) => `  - ${m}`).join('\n')}`);
}

export async function cmdRevise(cli: Cli): Promise<void> {
  const dir = resolveProjectDir(cli.need(0, 'project'), cli.cwd);
  const raw = cli.str('ops') ?? (cli.str('ops-file') ? readFileSync(join(cli.cwd, cli.str('ops-file')!), 'utf8') : null);
  if (!raw) throw new ReelsError('cli.usage', 'Usage: reels revise <project> --ops \'[{"op":"set-duration","scene":"hook","seconds":2}]\' (or --ops-file ops.json)');
  let ops: RevisionOp[];
  try {
    const parsed = JSON.parse(raw) as RevisionOp | RevisionOp[];
    ops = Array.isArray(parsed) ? parsed : [parsed];
  } catch (e) {
    throw new ReelsError('cli.json', `--ops is not valid JSON: ${(e as Error).message}`);
  }
  const r = revise(dir, ops);
  cli.out(r, [...r.summaries.map((s) => `  - ${s}`), `New duration: ${r.durationSeconds.toFixed(2)} s`, r.preservedRecordings.length ? `Recordings kept: ${r.preservedRecordings.join(', ')}` : '', r.backup ? `Previous version: ${r.backup}` : ''].filter(Boolean).join('\n'));
}

export async function cmdUndo(cli: Cli): Promise<void> {
  const dir = resolveProjectDir(cli.need(0, 'project'), cli.cwd);
  const restored = undo(dir);
  cli.out({ restored }, `Restored ${restored}`);
}

export async function cmdStoryboard(cli: Cli): Promise<void> {
  const dir = resolveProjectDir(cli.need(0, 'project'), cli.cwd);
  const file = join(dir, 'storyboard.json');
  if (!existsSync(file)) throw new ReelsError('storyboard.missing', `No storyboard.json in ${dir}`);
  const parsed = storyboardSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  if (!parsed.success) {
    cli.exitCode = 1;
    return cli.out({ valid: false, issues: formatZodIssues(parsed.error) }, `storyboard.json is invalid:\n${formatZodIssues(parsed.error).map((l) => `  - ${l}`).join('\n')}`);
  }
  const sb = parsed.data;
  const total = sb.scenes.reduce((s, x) => s + x.duration, 0);
  cli.out({ valid: true, durationSeconds: total, scenes: sb.scenes.length, claims: sb.claims.length, missingAssets: sb.missingAssets }, `storyboard.json is valid: ${sb.scenes.length} scenes, ~${total}s, ${sb.claims.length} sourced claim(s)${sb.missingAssets.length ? `, missing assets: ${sb.missingAssets.join(', ')}` : ''}`);
}

export function ensureDir(p: string): string {
  mkdirSync(p, { recursive: true });
  return p;
}
