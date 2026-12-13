// Signs one file with the configured provider. Used by Inno Setup's SignTool (setup, uninstaller):
//   node build/sign-file.ts <file>
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { signFile, signingConfig, verifyFiles } from './signing.ts';

const file = process.argv[2];
if (!file) {
  console.error('usage: node build/sign-file.ts <file>');
  process.exit(2);
}
const cfg = signingConfig();
const cache = join(resolve(fileURLToPath(import.meta.url), '..', '..'), '.cache', 'signing');
await signFile(file, cfg, cache);
const v = verifyFiles([file], cfg);
if (!v.ok) {
  console.error(v.problems.join('\n'));
  process.exit(1);
}
console.log(`signed ${file}`);
