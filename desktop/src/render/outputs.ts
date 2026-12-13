import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BrandProfile, PlatformId, VideoConfig } from '../schemas/index.ts';
import { getPlatform } from './platforms.ts';
import { type Report } from '../validation/report.ts';

export function normalizeHashtags(tags: string[]): string[] {
  const seen = new Set<string>();
  return tags
    .map((t) => (t.startsWith('#') ? t : `#${t}`))
    .filter((t) => {
      const k = t.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

/**
 * Formats the description for a platform from project.json `social` (written from the
 * storyboard and supplied material) plus the brand's hashtags. Copy is never generated here.
 */
export function socialText(config: VideoConfig, brand: BrandProfile | null, language: string, platform: PlatformId, report: Report): string | null {
  const copy = config.social[language]?.[platform];
  if (!copy) {
    report.warn('social.missing', `No ${platform} description for "${language}" in project.json social.${language}.${platform}`);
    return null;
  }
  const p = getPlatform(platform);
  const tags = normalizeHashtags([...copy.hashtags, ...(brand?.hashtags[language] ?? [])]);
  if (tags.length > p.social.maxHashtags) report.warn('social.hashtags', `${p.label}: ${tags.length} hashtags, the limit is ${p.social.maxHashtags}; extra ones were dropped`);
  const used = tags.slice(0, p.social.maxHashtags);
  const text = used.length > 0 ? `${copy.caption.trim()}\n\n${used.join(' ')}\n` : `${copy.caption.trim()}\n`;
  if (text.length > p.social.captionMaxChars) report.error('social.too-long', `${p.label} description has ${text.length} characters (max ${p.social.captionMaxChars})`);
  return text;
}

export interface VariantOutput {
  language: string;
  video: string;
  cover: string | null;
  subtitles: string | null;
  descriptions: Partial<Record<PlatformId, string>>;
  hashtags: string[];
  validationStatus: 'passed' | 'failed' | 'incomplete';
  durationSeconds: number;
}

/**
 * Hand-off for a publishing system (e.g. a Meta MCP server). Rendering never publishes;
 * `approval.required` stays true until a person approves in the publishing tool.
 */
export function writePublishManifest(outputDir: string, config: VideoConfig, variants: VariantOutput[]): string {
  const file = join(outputDir, 'publish-manifest.json');
  const manifest = {
    schema: 'reels.publish-manifest/v1',
    projectId: config.id,
    title: config.meta.title ?? config.id,
    platforms: config.platforms,
    createdAt: new Date().toISOString(),
    approval: { required: true, status: 'pending', note: 'Publishing requires explicit approval in the publishing system. The reels plugin never publishes.' },
    variants: variants.map((v) => ({
      language: v.language,
      video: v.video,
      cover: v.cover,
      subtitles: v.subtitles,
      descriptions: v.descriptions,
      durationSeconds: v.durationSeconds,
      validation: v.validationStatus,
      readyForReview: v.validationStatus === 'passed',
    })),
  };
  writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return file;
}
