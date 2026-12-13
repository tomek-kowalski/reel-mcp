import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Reel, ReelVersion } from '../jobs/manager.ts';

/**
 * Hand-off for a separate, optional publishing integration (e.g. a Meta MCP connector).
 * The video creator never publishes; the publishing tool must ask the user for approval.
 */
export interface PublishHandoff {
  schema: 'claude-reels.publish-handoff/v1';
  reelId: string;
  version: number;
  language: string;
  video: string;
  cover: string;
  descriptions: { facebook: string; instagram: string };
  durationSeconds: number;
  qualityCheck: 'passed' | 'failed' | 'incomplete';
  footage: 'assembled-from-user-materials';
  approval: { required: true; status: 'pending' };
}

export function buildHandoff(reel: Reel, v: ReelVersion): PublishHandoff {
  const r = v.result!;
  return {
    schema: 'claude-reels.publish-handoff/v1',
    reelId: reel.reelId,
    version: v.version,
    language: v.language,
    video: r.video,
    cover: r.cover,
    descriptions: { facebook: r.facebookText, instagram: r.instagramText },
    durationSeconds: r.durationSeconds,
    qualityCheck: r.validation,
    footage: 'assembled-from-user-materials',
    approval: { required: true, status: 'pending' },
  };
}

export function writePublishHandoff(reel: Reel, v: ReelVersion): string {
  const file = join(v.result!.internalDir, 'publish-handoff.json');
  writeFileSync(file, JSON.stringify(buildHandoff(reel, v), null, 2), 'utf8');
  return file;
}
