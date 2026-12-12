// Writes JSON Schemas (for editor autocompletion) generated from the Zod schemas.
//   node plugins/reels/scripts/generate-schemas.ts [--check]
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { brandProfileSchema, storyboardSchema, videoConfigSchema } from '../schemas/src/index.ts';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'schemas', 'json');
const schemas = { 'video-config': videoConfigSchema, brand: brandProfileSchema, storyboard: storyboardSchema };
const check = process.argv.includes('--check');
mkdirSync(out, { recursive: true });
let stale = 0;
for (const [name, schema] of Object.entries(schemas)) {
  const json = JSON.stringify(z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }), null, 2) + '\n';
  const file = join(out, `${name}.schema.json`);
  if (check) {
    if (!existsSync(file) || readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== json) {
      console.error(`stale: ${file}`);
      stale++;
    }
  } else writeFileSync(file, json);
}
if (stale) {
  console.error('Run "node plugins/reels/scripts/generate-schemas.ts" and commit the result.');
  process.exit(1);
}
console.log(check ? 'JSON Schemas are up to date' : `JSON Schemas written to ${out}`);
