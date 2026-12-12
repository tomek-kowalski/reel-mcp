import { cpSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brandProfileSchema } from '../../../schemas/src/index.ts';
import { brandRoots, editBrand, findBrand, listBrands, loadBrand, saveBrand, selectBrand, selectedBrand, validateBrand } from '../brand-store.ts';
import { ReelsError } from '../report.ts';
import { formatReportText } from './project.ts';
import type { Cli } from './types.ts';

export async function cmdBrand(cli: Cli): Promise<void> {
  const sub = cli.positionals[0] ?? 'list';
  const scope = (cli.str('scope') ?? 'user') as 'project' | 'user';
  if (scope !== 'project' && scope !== 'user') throw new ReelsError('cli.scope', '--scope must be "project" or "user"');
  switch (sub) {
    case 'list': {
      const selected = selectedBrand(cli.cwd);
      const list = listBrands(cli.cwd).map((b) => ({ ...b, selected: b.id === selected }));
      return cli.out(list, list.length ? list.map((b) => `${b.selected ? '*' : ' '} ${b.id.padEnd(24)} ${b.scope.padEnd(8)} ${b.dir}`).join('\n') : 'No brand profiles. Create one with "reels brand create --file brand.json".');
    }
    case 'show': {
      const { profile, location } = loadBrand(cli.need(1, 'brand-id'), cli.cwd);
      return cli.out({ location, profile }, JSON.stringify({ location, profile }, null, 2));
    }
    case 'create': {
      const file = cli.str('file');
      if (!file) throw new ReelsError('cli.usage', 'Usage: reels brand create --file brand.json [--scope user|project] [--assets <dir>]');
      const raw = JSON.parse(readFileSync(join(cli.cwd, file), 'utf8')) as Record<string, unknown>;
      const parsed = brandProfileSchema.safeParse(raw);
      if (!parsed.success) throw new ReelsError('brand.invalid', parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n'));
      if (findBrand(parsed.data.id, cli.cwd)?.scope === scope && !cli.flag('overwrite')) throw new ReelsError('brand.exists', `Brand "${parsed.data.id}" already exists in ${scope} scope`, 'Pass --overwrite to replace it.');
      const loc = saveBrand(raw, scope, cli.cwd);
      const assets = cli.str('assets');
      if (assets) cpSync(join(cli.cwd, assets), loc.dir, { recursive: true });
      const report = validateBrand(loc);
      return cli.out({ location: loc, ...report.toJSON() }, `Saved ${loc.file}\n${formatReportText(report.toJSON())}`);
    }
    case 'copy': {
      const id = cli.need(1, 'brand-id');
      const src = findBrand(id, cli.cwd);
      if (!src) throw new ReelsError('brand.not-found', `Brand "${id}" not found`);
      const root = brandRoots(cli.cwd).find((r) => r.scope === scope)!;
      const target = join(root.dir, cli.str('as') ?? id);
      if (existsSync(target) && !cli.flag('overwrite')) throw new ReelsError('brand.exists', `${target} exists`, 'Pass --overwrite.');
      cpSync(src.dir, target, { recursive: true });
      if (cli.str('as')) editBrand(cli.str('as')!, 'id', cli.str('as'), cli.cwd);
      return cli.out({ copied: target }, `Copied ${src.dir} → ${target}`);
    }
    case 'select': {
      const file = selectBrand(cli.need(1, 'brand-id'), scope, cli.cwd);
      return cli.out({ selected: cli.positionals[1], file }, `Selected "${cli.positionals[1]}" (${scope}: ${file})`);
    }
    case 'set':
    case 'edit': {
      const id = cli.need(1, 'brand-id');
      const path = cli.need(2, 'path');
      const rawValue = cli.positionals[3];
      if (rawValue === undefined) throw new ReelsError('cli.usage', 'Usage: reels brand set <id> <path> <json-or-text>');
      let value: unknown;
      try {
        value = JSON.parse(rawValue);
      } catch {
        value = rawValue; // plain text
      }
      const loc = editBrand(id, path, value, cli.cwd);
      return cli.out({ updated: loc.file, path }, `Updated ${path} in ${loc.file}`);
    }
    case 'validate': {
      const ids = cli.positionals[1] ? [cli.positionals[1]] : listBrands(cli.cwd).map((b) => b.id);
      const results = ids.map((id) => {
        const loc = findBrand(id, cli.cwd);
        if (!loc) throw new ReelsError('brand.not-found', `Brand "${id}" not found`);
        return { id, ...validateBrand(loc).toJSON() };
      });
      if (results.some((r) => r.status === 'failed')) cli.exitCode = 1;
      return cli.out(results, results.map((r) => `${r.id}: ${formatReportText(r)}`).join('\n'));
    }
    default:
      throw new ReelsError('cli.usage', `Unknown brand command "${sub}". Use list, show, create, copy, select, set, validate.`);
  }
}
