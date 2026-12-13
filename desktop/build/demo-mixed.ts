// Demonstration: 2 real MP4 recordings + 5 photos → reel (default folders).   node build/demo-mixed.ts <videosDir>
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { connect, ROOT, text } from '../tests/helpers.ts';

const videos = process.argv[2]!;
const photos = join(ROOT, 'examples', 'demo-photos');
const { client, close } = await connect({ CLAUDE_REELS_TEST_NO_OPEN: '1' });
const files = [...readdirSync(videos).filter((f) => f.endsWith('.mp4')).map((f) => join(videos, f)), ...readdirSync(photos).map((f) => join(photos, f))];
const media = await client.callTool({ name: 'add_media', arguments: { paths: files, language: 'pl' } }, { timeout: 900_000 });
console.log(text(media as never).split('\n').slice(0, 9).join('\n'));
const ids = [...text(media as never).matchAll(/(a[0-9a-f]{10}): (image|video)/g)].map((m) => ({ id: m[1]!, kind: m[2]! }));
const r = await client.callTool({ name: 'create_reel', arguments: {
  instruction: 'Przygotuj rolkę na Facebooka i Instagrama z tych dwóch filmów i pięciu zdjęć.',
  title: 'Szafki filmy i zdjecia',
  subject: 'Szafki na wymiar',
  headline: 'Zaprojektuj szafkę w 3D',
  subheadline: 'Dąb, orzech, biel i szałwia',
  keyPoints: ['Obracasz i oglądasz z każdej strony', 'Kolor zmieniasz jednym kliknięciem', 'Drzwi i półki według potrzeb'],
  callToAction: 'Zaprojektuj swoją szafkę',
  clips: ids.filter((x) => x.kind === 'video').map((x) => x.id),
  photos: ids.filter((x) => x.kind === 'image').map((x) => x.id),
  style: 'dynamic',
  music: 'upbeat',
  facebookDescription: 'Zaprojektuj szafkę w 3D: obróć ją, zmień kolor i dodaj półki – wszystko w przeglądarce. Dąb, orzech, biel i szałwia.',
  instagramDescription: 'Szafka w 3D 🪵 Obracasz, zmieniasz kolor, dodajesz półki. Który wariant wybierasz?',
  hashtags: ['meble', 'szafki', 'konfigurator3d', 'wnętrza'],
} }, { timeout: 900_000 });
const reelId = (r as { structuredContent: { reelId: string } }).structuredContent.reelId;
for (;;) {
  const s = text((await client.callTool({ name: 'reel_status', arguments: { reelId } })) as never);
  if (!/being created/.test(s)) { console.log(s.split('\n')[0]); break; }
  await new Promise((res) => setTimeout(res, 3000));
}
console.log(`reel ${reelId}`);
await close();
