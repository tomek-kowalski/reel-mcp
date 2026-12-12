// Validates the marketplace and plugin manifests, skills and agents of this repository.
//   node plugins/reels/scripts/validate-manifests.ts [repo-root]
// When the `claude` CLI is available, also runs `claude plugin validate --strict`.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { z } from 'zod';

const kebab = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const pluginManifestSchema = z
  .object({
    name: z.string().regex(kebab),
    displayName: z.string().optional(),
    version: z.string().optional(),
    description: z.string().optional(),
    author: z.object({ name: z.string(), email: z.string().optional(), url: z.string().optional() }).optional(),
    homepage: z.string().optional(),
    repository: z.string().optional(),
    license: z.string().optional(),
    keywords: z.array(z.string()).optional(),
  })
  .strict();

export const marketplaceSchema = z.object({
  $schema: z.string().optional(),
  name: z.string().regex(kebab),
  description: z.string().optional(),
  owner: z.object({ name: z.string().min(1), email: z.string().optional(), url: z.string().optional() }),
  plugins: z
    .array(
      z.object({
        name: z.string().regex(kebab),
        source: z.union([z.string().startsWith('./'), z.object({ source: z.string() }).passthrough()]),
        description: z.string().optional(),
        version: z.string().optional(),
        category: z.string().optional(),
        keywords: z.array(z.string()).optional(),
      }),
    )
    .min(1),
});

/** Parses YAML-like frontmatter (key: value lines) of a Markdown file. */
export function frontmatter(md: string): Record<string, string> | null {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(md);
  if (!m) return null;
  const out: Record<string, string> = {};
  for (const line of m[1]!.split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (kv) out[kv[1]!] = kv[2]!.replace(/^["']|["']$/g, '');
  }
  return out;
}

export function validateRepository(root: string): string[] {
  const errors: string[] = [];
  const readJson = (file: string): unknown => {
    try {
      return JSON.parse(readFileSync(file, 'utf8'));
    } catch (e) {
      errors.push(`${file}: ${(e as Error).message}`);
      return null;
    }
  };
  const mpFile = join(root, '.claude-plugin', 'marketplace.json');
  if (!existsSync(mpFile)) return [`missing ${mpFile}`];
  const mp = marketplaceSchema.safeParse(readJson(mpFile));
  if (!mp.success) return mp.error.issues.map((i) => `marketplace.json ${i.path.join('.')}: ${i.message}`);
  for (const entry of mp.data.plugins) {
    if (typeof entry.source !== 'string') continue;
    if (entry.source.includes('..')) errors.push(`plugin ${entry.name}: source must not contain ".."`);
    const dir = resolve(root, entry.source);
    const manifestFile = join(dir, '.claude-plugin', 'plugin.json');
    if (!existsSync(manifestFile)) {
      errors.push(`plugin ${entry.name}: ${manifestFile} not found`);
      continue;
    }
    const pm = pluginManifestSchema.safeParse(readJson(manifestFile));
    if (!pm.success) {
      errors.push(...pm.error.issues.map((i) => `plugin.json ${i.path.join('.')}: ${i.message}`));
      continue;
    }
    if (pm.data.name !== entry.name) errors.push(`marketplace entry "${entry.name}" does not match plugin.json name "${pm.data.name}"`);
    if (entry.version && pm.data.version && entry.version !== pm.data.version) errors.push(`version mismatch: marketplace ${entry.version}, plugin.json ${pm.data.version}`);
    const skillsDir = join(dir, 'skills');
    if (existsSync(skillsDir)) {
      for (const s of readdirSync(skillsDir, { withFileTypes: true }).filter((d) => d.isDirectory())) {
        const file = join(skillsDir, s.name, 'SKILL.md');
        if (!existsSync(file)) {
          errors.push(`skill ${s.name}: SKILL.md missing`);
          continue;
        }
        const fm = frontmatter(readFileSync(file, 'utf8'));
        if (!fm) errors.push(`skill ${s.name}: no frontmatter`);
        else {
          if (!fm.description || fm.description.length < 40) errors.push(`skill ${s.name}: description missing or too short`);
          if (fm.name && fm.name !== s.name) errors.push(`skill ${s.name}: frontmatter name "${fm.name}" differs from folder`);
        }
        const body = readFileSync(file, 'utf8');
        if (/[A-Za-z]:\\\\|\/Users\/|\/home\//.test(body)) errors.push(`skill ${s.name}: contains an absolute path`);
      }
    }
    const agentsDir = join(dir, 'agents');
    if (existsSync(agentsDir)) {
      for (const f of readdirSync(agentsDir).filter((x) => x.endsWith('.md'))) {
        const fm = frontmatter(readFileSync(join(agentsDir, f), 'utf8'));
        if (!fm?.name || !fm.description) errors.push(`agent ${f}: name and description are required`);
      }
    }
  }
  return errors;
}

function runClaudeValidate(root: string): { ran: boolean; ok: boolean; output: string } {
  const probe = spawnSync('claude', ['--version'], { encoding: 'utf8', shell: process.platform === 'win32' });
  if (probe.status !== 0) return { ran: false, ok: true, output: 'claude CLI not found; skipped' };
  const cmd = process.platform === 'win32' ? `claude plugin validate "${root}" --strict` : 'claude';
  const r = process.platform === 'win32'
    ? spawnSync(cmd, { encoding: 'utf8', shell: true })
    : spawnSync('claude', ['plugin', 'validate', root, '--strict'], { encoding: 'utf8' });
  return { ran: true, ok: r.status === 0, output: `${r.stdout}${r.stderr}`.trim() };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const root = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'));
  const errors = validateRepository(root);
  for (const e of errors) console.error(`✗ ${e}`);
  if (errors.length === 0) console.log('✓ marketplace.json, plugin.json, skills and agents are valid');
  const cv = runClaudeValidate(root);
  console.log(cv.ran ? `claude plugin validate --strict: ${cv.ok ? 'passed' : 'FAILED'}\n${cv.output}` : cv.output);
  process.exit(errors.length > 0 || !cv.ok ? 1 : 0);
}
