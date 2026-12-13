// Creates the demonstration reel through the built extension (default folders: Videos/Claude Reels).
//   node build/demo.ts
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { connect, ROOT, text } from '../tests/helpers.ts';

const photos = join(ROOT, 'examples', 'demo-photos');
const { client, close } = await connect({ CLAUDE_REELS_TEST_NO_OPEN: '1' });
const media = await client.callTool({ name: 'add_media', arguments: { paths: readdirSync(photos).map((f) => join(photos, f)), language: 'pl' } }, { timeout: 600_000 });
const ids = [...text(media as never).matchAll(/(a[0-9a-f]{10}):/g)].map((m) => m[1]!);
// The brief below is what Claude writes from the user's sentence and the photos.
const r = await client.callTool({ name: 'create_reel', arguments: {
  instruction: 'Przygotuj rolkę na Facebooka i Instagrama promującą nasze nowe meble. Wykorzystaj załączone zdjęcia.',
  title: 'Nowe szafki',
  subject: 'Nowe szafki',
  headline: 'Nowe szafki w czterech wykończeniach',
  subheadline: 'Dąb, orzech, biel i szałwia',
  keyPoints: ['Dąb, orzech, biel i szałwia', 'Wąskie i szerokie modele', 'Otwarte półki lub drzwi'],
  callToAction: 'Zapytaj o swoją szafkę',
  photos: ids,
  style: 'balanced',
  music: 'upbeat',
  facebookDescription: 'Nowe szafki już są! 🪵 Cztery wykończenia: dąb, orzech, biel i szałwia. Wybierz wąski lub szeroki model, z drzwiami albo z otwartymi półkami. Napisz do nas, a dobierzemy szafkę do Twojego wnętrza.',
  instagramDescription: 'Nowe szafki 🪵 Dąb, orzech, biel czy szałwia – który kolor wybierasz? Wąskie i szerokie modele, z drzwiami lub otwartymi półkami. Napisz do nas!',
  hashtags: ['meble', 'szafki', 'wnętrza', 'nowość', 'drewno'],
} }, { timeout: 600_000 });
const reelId = (r as { structuredContent: { reelId: string } }).structuredContent.reelId;
for (;;) {
  const s = text((await client.callTool({ name: 'reel_status', arguments: { reelId } })) as never);
  if (!/being created/.test(s)) { console.log(s); break; }
  await new Promise((res) => setTimeout(res, 3000));
}
console.log(`reel ${reelId}`);
await close();
