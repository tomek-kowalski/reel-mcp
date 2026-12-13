// Manual smoke run: node build/smoke.ts
import { join } from 'node:path';
import { cleanup, connect, tempDir, text, writePhoto } from '../tests/helpers.ts';

const work = tempDir();
const data = join(work, 'data');
const out = join(work, 'videos');
writePhoto(join(work, 'p1.png'), 1600, 1200, 30);
writePhoto(join(work, 'p2.png'), 1200, 1600, 200);
writePhoto(join(work, 'p3.png'), 1500, 1500, 120);
const { client, close } = await connect({ CLAUDE_REELS_DATA: data, CLAUDE_REELS_OUTPUT: out, CLAUDE_REELS_TEST_NO_OPEN: '1' });
const tools = await client.listTools();
console.log('tools:', tools.tools.map((t) => t.name).join(', '));
const photoDir = join(import.meta.dirname, '..', 'examples', 'demo-photos');
const photos = (await import('node:fs')).readdirSync(photoDir).map((f) => join(photoDir, f));
const media = await client.callTool({ name: 'add_media', arguments: { paths: photos } });
console.log(text(media as never));
const ids = [...text(media as never).matchAll(/(a[0-9a-f]{10}):/g)].map((m) => m[1]);
const t0 = Date.now();
const reel = await client.callTool({ name: 'create_reel', arguments: {
  instruction: 'Przygotuj rolkę na Facebooka i Instagrama promującą nasze nowe meble. Wykorzystaj załączone zdjęcia.',
  title: 'Nowe meble', subject: 'Nowe meble', headline: 'Nowa kolekcja mebli', keyPoints: ['Cztery wykończenia drewna', 'Szerokość od 40 do 160 cm', 'Półki dodasz w każdej chwili'],
  callToAction: 'Sprawdź kolekcję', photos: ids, facebookDescription: 'Poznaj naszą nową kolekcję mebli.', instagramDescription: 'Nowa kolekcja mebli już jest!', hashtags: ['meble'] } }, { timeout: 600_000 });
console.log(text(reel as never).slice(0, 400));
const sc = (reel as { structuredContent?: { reelId: string } }).structuredContent!;
for (;;) {
  const s = await client.callTool({ name: 'reel_status', arguments: { reelId: sc.reelId } });
  const tx = text(s as never);
  if (!/being created/.test(tx)) { console.log(tx); break; }
  console.log(tx.slice(0, 120));
  await new Promise((r) => setTimeout(r, 5000));
}
console.log(`total ${(Date.now() - t0) / 1000}s, work dir ${work}`);
await close();
if (process.argv.includes('--clean')) cleanup(work);
