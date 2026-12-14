import { copyFileSync, existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';
import { importFiles, type ImportProblem } from '../assets/import.ts';
import { describeAsset, getAsset } from '../assets/store.ts';
import type { Asset } from '../assets/types.ts';
import { analyzeWebsite } from '../assets/website.ts';
import { brandUpdateSchema, defaultBrand, saveBrand } from '../brand/store.ts';
import { briefPatchSchema, briefSchema } from '../creative/brief.ts';
import { chooseFiles, chooseFolderMedia, chooseSavePath, copyToClipboard, openWithDefaultApp, revealInFolder } from '../deps/desktop.ts';
import { withBrowserSession } from '../deps/browser.ts';
import { log } from '../deps/logger.ts';
import { subdir } from '../deps/paths.ts';
import { detectLanguage } from '../i18n/detect.ts';
import { allMessages, t, type Lang } from '../i18n/messages.ts';

const uiMessages = (lang: string) => ({ ...allMessages(lang), __lang: lang });
import { adjustedCount, createReel, getReel, latest, markUiSeen, reviseReel, versionStatusText, waitForStart, type Reel, type ReelVersion } from '../jobs/manager.ts';
import type { MessageKey } from '../i18n/messages.ts';
import { writePublishHandoff } from '../publish/handoff.ts';
import { newerVersion, RELEASES_URL } from '../deps/update-check.ts';
import { viewHtml } from './view-html.ts';

export const VERSION = '0.3.3';
/** Versioned, so Claude Desktop never shows a cached chat window of an earlier version. */
export const VIEW_URI = `ui://claude-reels/studio-${VERSION}.html`;

export const INSTRUCTIONS = `Claude Reels creates finished Facebook/Instagram Reels (real MP4 videos) for people with no technical knowledge.

How to work:
- Do everything automatically. Never mention files formats, folders, settings, JSON, rendering, FFmpeg or other technical terms. Ask a question only when essential information is genuinely missing (e.g. there are no photos, no website and no product description at all).
- Reply in the user's language (Polish, English or German).
- Materials: when the user attached or mentions photos or videos (also "I have my own videos"), call add_media (it opens the normal "choose files" window so they can pick the same files from their computer; pass "paths" when you already know file paths). For a website address call analyze_website. Look at the returned images to understand the subject.
- Then call create_reel once with a complete brief: headline, key points, call to action and both social descriptions written by you in the video language, using only facts from the user's words, their materials or the website. Never invent features, prices, numbers or testimonials.
- create_reel returns immediately; creating the video takes from under a minute to several minutes. The chat window shows a progress bar, then the finished video, a Save button and copyable descriptions automatically. Do not ask for confirmation between steps. Tell the user briefly that the reel is being created and the progress is shown above. A reel that is "being created" has NOT failed: never say it could not be created unless reel_status reports that it could not be created. When the user asks, or to give them the descriptions afterwards, call reel_status (it answers immediately).
- Changes ("shorter", "add our logo", "change the music", "more product photos", "more dynamic", "German version") → call revise_reel with only the changed fields (e.g. targetSeconds, logo, music, photos, style, or language plus translated texts).
- "Remember this logo and colours as our company" → remember_brand.
- The videos are assembled from the user's own materials (no AI-generated footage). Publishing to Facebook/Instagram is not done by this tool.`;

const textContent = (text: string) => ({ type: 'text' as const, text });

/**
 * Result of a tool used only by the chat window: the data is sent both as structured content and
 * as JSON text, because a host may pass only the text on to the window.
 */
function appResult(data: Record<string, unknown>, isError = false) {
  return { content: [textContent(JSON.stringify(data))], structuredContent: data, ...(isError ? { isError: true } : {}) };
}

/** Logs what the chat window sees: the first request per reel and every state change (per process). */
const viewLogged = new Map<string, string>();
function logViewStatus(reelId: string, v: ReelVersion | null): void {
  const key = v ? `${v.version}:${v.state}` : 'unknown';
  if (viewLogged.get(reelId) === key) return;
  viewLogged.set(reelId, key);
  log('info', `view status ${reelId}`, v ? { version: v.version, state: v.state, progress: Math.round(v.progress * 100), pid: process.pid } : { state: 'unknown', pid: process.pid });
}

/** Images Claude looks at: the thumbnail, or for videos up to three frames (times are in the text). */
function assetImages(a: Asset): Array<{ type: 'image'; data: string; mimeType: string }> {
  if (a.video?.keyframes.length) return a.video.keyframes.slice(0, 3).filter((k) => existsSync(k.file)).map((k) => ({ type: 'image' as const, data: readFileSync(k.file).toString('base64'), mimeType: 'image/jpeg' }));
  const t = thumbContent(a);
  return t ? [t] : [];
}

function thumbContent(a: Asset): { type: 'image'; data: string; mimeType: string } | null {
  if (!a.thumb || !existsSync(a.thumb)) return null;
  return { type: 'image', data: readFileSync(a.thumb).toString('base64'), mimeType: 'image/jpeg' };
}

const IMPORT_TEXT: Record<ImportProblem['reason'], MessageKey> = { unsupported: 'import_unsupported', heic: 'import_unsupported', unreadable: 'import_unreadable', empty: 'import_empty', missing: 'import_missing', 'too-large': 'import_too_large' };

/** A skipped file: always a warning, never "the reel cannot be created" (the other files are used). */
function problemText(p: ImportProblem, lang: Lang): string {
  const text = t(IMPORT_TEXT[p.reason], lang, { name: basename(p.file) });
  return p.reason === 'heic' ? `${text} ${t('note_heic', lang)}` : text;
}

/** Skipped files are warnings while other files remain usable; only "nothing usable" is an error. */
export function importIssues(problems: ImportProblem[], imported: number, lang: Lang) {
  return problems.map((p) => ({ level: imported > 0 ? ('WARNING' as const) : ('ERROR' as const), code: `import.${p.reason}`, message: problemText(p, lang) }));
}

function assetView(a: Asset) {
  return {
    id: a.id,
    name: a.name,
    kind: a.kind,
    thumb: a.thumb && existsSync(a.thumb) ? `data:image/jpeg;base64,${readFileSync(a.thumb).toString('base64')}` : null,
  };
}

/**
 * Structured result of a reel job: one authoritative state, progress, blocking errors, warnings,
 * information, automatic corrections, the verified output and its quality checks.
 */
export function reelView(reel: Reel, v: ReelVersion) {
  const r = v.state === 'COMPLETED' ? v.result : undefined;
  const plain = (list: Array<{ code: string; message: string; level?: string }>) => list.map(({ code, message, level }) => ({ code, message, ...(level ? { level } : {}) }));
  return {
    kind: 'reel' as const,
    jobId: `${reel.reelId}-v${v.version}`,
    reelId: reel.reelId,
    version: v.version,
    title: reel.title,
    language: v.language,
    state: v.state,
    progress: Math.round(v.progress * 1000) / 1000,
    statusText: versionStatusText(v),
    // Same information in the fields of chat windows up to 0.3.0 (a host may still show one).
    status: v.state === 'COMPLETED' ? 'done' : v.state === 'FAILED' || v.state === 'CANCELLED' ? 'failed' : v.state === 'IDLE' ? 'queued' : 'working',
    stageText: versionStatusText(v),
    recovering: v.recovering,
    ready: Boolean(r),
    errors: plain(v.errors),
    warnings: plain(v.warnings),
    info: plain(v.info),
    corrections: plain(v.corrections),
    outputPath: r?.video ?? null,
    quality: r ? { status: r.quality?.status ?? r.validation, checksPassed: r.quality?.checksPassed ?? null, checksFailed: r.quality?.checksFailed ?? null, checksSkipped: r.quality?.checksSkipped ?? null } : null,
    ui: uiMessages(v.language),
    result: r
      ? {
          durationSeconds: Math.round(r.durationSeconds * 10) / 10,
          facebook: r.facebookText,
          instagram: r.instagramText,
          fileName: basename(r.video),
          folderName: basename(r.folder),
          checked: (r.quality?.status ?? r.validation) === 'passed',
          coverThumb: existsSync(r.cover) ? `data:image/png;base64,${readFileSync(r.cover).toString('base64')}` : null,
          previewBytes: r.preview && existsSync(r.preview) ? statSync(r.preview).size : 0,
        }
      : null,
  };
}

let updateNote: string | null = null;

function reelText(reel: Reel, v: ReelVersion): string {
  const status = versionStatusText(v);
  if (v.state === 'FAILED') return `Reel ${reel.reelId} (version ${v.version}) could not be created. Tell the user: ${status}`;
  if (v.state === 'CANCELLED') return `Reel ${reel.reelId} (version ${v.version}) was cancelled. Nothing else to do unless the user asks again.`;
  const r = v.state === 'COMPLETED' ? v.result : undefined;
  if (!r) {
    return `Reel ${reel.reelId} version ${v.version} is being created (${Math.round(v.progress * 100)}%: ${status}). This is normal progress, not a failure. The chat window shows the progress bar and then the finished video. Call reel_status again later (it answers immediately) to tell the user when the reel is finished and to give them the descriptions.`;
  }
  const adjusted = adjustedCount(v) > 0;
  return [
    `Reel ${reel.reelId} version ${v.version} is ready (${r.durationSeconds.toFixed(1)} s, ${v.language}). Quality check: passed (verified file: ${r.video}).`,
    `Tell the user: ${status}`,
    `It is saved in the user's Videos folder ("Claude Reels/${basename(r.folder)}"). The chat window shows the video, a Save button and copy buttons.`,
    `Facebook description:\n${r.facebookText}`,
    `Instagram description:\n${r.instagramText}`,
    adjusted ? `Mention briefly (the reel was made successfully): ${[...v.warnings, ...v.corrections.filter((c) => c.code !== 'image-resized')].map((x) => x.message).join(' ')}` : '',
    updateNote,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Tool result for a reel: isError only when the job really failed. */
export function reelResult(reel: Reel, v: ReelVersion, cover: { type: 'image'; data: string; mimeType: string } | null) {
  return { content: [textContent(reelText(reel, v)), ...(cover ? [cover] : [])], structuredContent: reelView(reel, v), ...(v.state === 'FAILED' ? { isError: true } : {}) };
}

async function coverImage(v: ReelVersion): Promise<{ type: 'image'; data: string; mimeType: string } | null> {
  if (v.state !== 'COMPLETED' || !v.result || !existsSync(v.result.cover)) return null;
  return { type: 'image', data: readFileSync(v.result.cover).toString('base64'), mimeType: 'image/png' };
}

export function createServer(): McpServer {
  const server = new McpServer({ name: 'claude-reels', version: VERSION }, { capabilities: { tools: {}, resources: {} }, instructions: INSTRUCTIONS });
  const ui = { ui: { resourceUri: VIEW_URI } };
  const appOnly = { ui: { resourceUri: VIEW_URI, visibility: ['app'] as Array<'app' | 'model'> } };

  registerAppResource(server, 'Claude Reels', VIEW_URI, { mimeType: RESOURCE_MIME_TYPE, description: 'Progress, preview and saving of reels' }, async () => ({
    contents: [{ uri: VIEW_URI, mimeType: RESOURCE_MIME_TYPE, text: viewHtml(), _meta: { ui: { prefersBorder: false, permissions: { clipboardWrite: {} } } } }],
  }));

  registerAppTool(
    server,
    'add_media',
    {
      title: 'Add photos or videos',
      description:
        'Adds the user\'s photos, videos (MP4, MOV, WebM, M4V, AVI, MKV, phone recordings), logo or music. Without "paths" it opens the normal "choose files" window on the user\'s computer (folder: true lets them pick a whole folder). Use it whenever the user has or mentions their own photos or videos — files attached in the chat cannot be read by this tool, so ask them to pick the same files in the window. Returns asset ids, previews and for videos representative frames with times, sound and suggested fragments, so you can decide which parts to use. Originals are never changed.',
      inputSchema: z.object({
        paths: z.array(z.string()).max(40).optional().describe('Known file paths (optional). Omit to let the user choose files.'),
        purpose: z.enum(['photos', 'logo', 'music']).default('photos'),
        folder: z.boolean().default(false).describe('Let the user pick a whole folder of photos and videos instead of single files'),
        language: z.enum(['pl', 'en', 'de']).optional().describe("The user's language, for the window title"),
      }),
      annotations: { readOnlyHint: false, openWorldHint: false },
      _meta: ui,
    },
    async ({ paths, purpose, language, folder }) => {
      const lang = (language ?? 'pl') as Lang;
      const chosen = paths && paths.length > 0 ? paths : folder ? await chooseFolderMedia(t('ui_add_folder', lang)) : await chooseFiles({ title: t('ui_add_photos', lang), kind: purpose === 'logo' ? 'image' : purpose === 'music' ? 'audio' : 'media', multiple: purpose === 'photos' });
      if (chosen.length === 0) return { content: [textContent('The user closed the file window without choosing files. Ask whether they want to add photos or use a website address instead.')], structuredContent: { kind: 'media', assets: [], problems: [], ui: uiMessages(lang) } };
      const { assets, problems } = await withBrowserSession(() => importFiles(chosen, 'user'));
      const content: Array<ReturnType<typeof textContent> | { type: 'image'; data: string; mimeType: string }> = [
        textContent(
          [
            `Prepared ${assets.length} file(s) for purpose "${purpose}":`,
            ...assets.map(describeAsset),
            problems.length && assets.length ? `Skipped files (warning, not an error – the reel can be made from the other files; mention briefly): ${problems.map((p) => problemText(p, lang)).join(' ')}` : '',
            problems.length && !assets.length ? `None of the chosen files can be used: ${problems.map((p) => problemText(p, lang)).join(' ')} Ask the user for other photos or videos.` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        ),
      ];
      let images = 0;
      for (const a of assets) {
        for (const img of assetImages(a)) if (images++ < 14) content.push(img);
        if (a.video?.keyframes.length) content.push(textContent(`Frames above for ${a.id} at ${a.video.keyframes.slice(0, 3).map((k) => `${k.t.toFixed(1)} s`).join(', ')}.`));
      }
      return { content, structuredContent: { kind: 'media', assets: assets.map(assetView), problems: problems.map((p) => problemText(p, lang)), issues: importIssues(problems, assets.length, lang), ui: uiMessages(lang) } };
    },
  );

  server.registerTool(
    'analyze_website',
    {
      title: 'Read a website',
      description: 'Reads a website the user gave: texts, product images, logo, brand colours and fonts, a screenshot and a short scroll recording of the real page. Use the returned facts (only these) for the reel texts.',
      inputSchema: z.object({ url: z.string().min(3), record: z.boolean().default(true).describe('Make a short scroll recording of the page for a website demonstration scene') }),
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ url, record }) => {
      try {
        const info = await withBrowserSession(() => analyzeWebsite(url, { record }));
        const lines = [
          `Website ${info.url}`,
          `Title: ${info.title}`,
          info.description ? `Description: ${info.description}` : '',
          info.headings.length ? `Headings: ${info.headings.join(' | ')}` : '',
          info.paragraphs.length ? `Text: ${info.paragraphs.slice(0, 6).join(' / ')}` : '',
          info.language ? `Page language: ${info.language}` : '',
          info.colors.length ? `Brand colours: ${info.colors.join(', ')}` : '',
          info.fonts.length ? `Fonts: ${info.fonts.join(', ')}` : '',
          `Images: ${info.images.map(describeAsset).join('; ') || 'none'}`,
          info.logo ? `Logo: ${describeAsset(info.logo)}` : 'Logo: not found',
          info.screenshot ? `Screenshot: ${describeAsset(info.screenshot)}` : '',
          info.recording ? `Scroll recording (use as websiteRecording): ${describeAsset(info.recording)}` : '',
        ].filter(Boolean);
        const content: Array<ReturnType<typeof textContent> | { type: 'image'; data: string; mimeType: string }> = [textContent(lines.join('\n'))];
        for (const a of [...info.images.slice(0, 5), ...(info.logo ? [info.logo] : [])]) {
          const img = thumbContent(a);
          if (img) content.push(img);
        }
        return { content };
      } catch (e) {
        log('warn', 'website analysis failed', e);
        const lang = detectLanguage(url, 'pl');
        return { content: [textContent(`The website could not be read. Tell the user: ${t('err_website', lang, { url })}`)], isError: true };
      }
    },
  );

  registerAppTool(
    server,
    'create_reel',
    {
      title: 'Create the reel',
      description:
        'Creates the finished vertical MP4 reel (1080×1920, 30 fps) from your brief: plans scenes, animations, captions, music, branding and length automatically, edits the user\'s video clips (best fragments, framing for vertical, original sound where useful, mixed with photos), renders, checks quality and writes the Facebook and Instagram descriptions. Clips may be plain asset ids (automatic) or objects with start/end/keepAudio/framing/caption when you saw in the frames which part matters. Call it once per request; progress and the video appear in the chat automatically.',
      inputSchema: briefSchema,
      annotations: { readOnlyHint: false, openWorldHint: false },
      _meta: ui,
    },
    async (brief) => {
      const created = createReel(brief);
      const v = (await waitForStart(created.reelId)) ?? latest(created);
      const reel = getReel(created.reelId) ?? created;
      return reelResult(reel, v, await coverImage(v));
    },
  );

  registerAppTool(
    server,
    'revise_reel',
    {
      title: 'Change the reel',
      description:
        'Makes a new version of an existing reel with the requested changes. Send only changed brief fields: shorter/longer → targetSeconds; "more dynamic" → style "dynamic"; new music → music ("calm", "upbeat", "elegant", "none" or an audio asset id); add logo → logo asset id; more product photos → photos; another language → language plus all texts translated (headline, subheadline, keyPoints, callToAction, descriptions, hashtags). Video requests change clips (send the full clips list): "use more of the second video" → that clip fragments: 2–3; "remove the first five seconds" → start: 5; "keep the original sound" / "remove the sound from the recordings" → keepAudio true/false; "don\'t crop the sides" → framing "blur" (or "fit"); "show more of the product" → more photos/fragments with the product.',
      inputSchema: z.object({ reelId: z.string(), changes: briefPatchSchema }),
      _meta: ui,
    },
    async ({ reelId, changes }) => {
      const reel = reviseReel(reelId, changes);
      if (!reel) return { content: [textContent(`Unknown reel. Tell the user: ${t('err_unknown_reel', 'pl')}`)], isError: true };
      const v = (await waitForStart(reelId)) ?? latest(reel);
      return reelResult(getReel(reelId) ?? reel, v, await coverImage(v));
    },
  );

  server.registerTool(
    'reel_status',
    { title: 'Reel status', description: 'Progress or result of a reel (only when the user asks about it).', inputSchema: z.object({ reelId: z.string() }), annotations: { readOnlyHint: true } },
    async ({ reelId }) => {
      const reel = getReel(reelId);
      if (!reel) return { content: [textContent('Unknown reel.')], isError: true };
      const v = latest(reel);
      return reelResult(reel, v, await coverImage(v));
    },
  );

  // ---- View-only tools (called by the chat window, hidden from the model) ----
  registerAppTool(server, 'ui_status', { title: 'View status', description: 'Status for the view.', inputSchema: z.object({ reelId: z.string() }), _meta: appOnly }, async ({ reelId }) => {
    const reel = getReel(reelId);
    markUiSeen(reelId);
    if (!reel) {
      logViewStatus(reelId, null);
      return appResult({ kind: 'unknown', reelId }, true);
    }
    const v = latest(reel);
    logViewStatus(reelId, v);
    return appResult(reelView(reel, v));
  });

  registerAppTool(
    server,
    'ui_preview_chunk',
    { title: 'Preview data', description: 'Preview video bytes for the view.', inputSchema: z.object({ reelId: z.string(), version: z.number().int(), offset: z.number().int().min(0), length: z.number().int().min(1).max(4_000_000) }), _meta: appOnly },
    async ({ reelId, version, offset, length }) => {
      const v = getReel(reelId)?.versions.find((x) => x.version === version);
      if (!v?.result || v.state !== 'COMPLETED' || !v.result.preview || !existsSync(v.result.preview)) return appResult({ ready: false }, true);
      const buf = readFileSync(v.result.preview);
      const chunk = buf.subarray(offset, offset + length);
      return appResult({ data: chunk.toString('base64'), total: buf.length, offset });
    },
  );

  registerAppTool(server, 'save_reel', { title: 'Save the video', description: 'Opens the normal "Save as" window so the user can save the finished MP4 (with cover and descriptions) where they like.', inputSchema: z.object({ reelId: z.string() }), _meta: ui }, async ({ reelId }) => {
    const reel = getReel(reelId);
    const v = reel ? latest(reel) : null;
    if (!v?.result || v.state !== 'COMPLETED') return { content: [textContent('The reel is not ready yet.')], isError: true };
    const target = await chooseSavePath(t('ui_save', v.language), v.result.video);
    if (!target) return { content: [textContent('cancelled')], structuredContent: { saved: false } };
    const dest = target.toLowerCase().endsWith('.mp4') ? target : `${target}.mp4`;
    if (dest !== v.result.video) {
      copyFileSync(v.result.video, dest);
      const base = dest.slice(0, -4);
      copyFileSync(v.result.cover, `${base}-${v.language === 'pl' ? 'okladka' : 'cover'}.png`);
      copyFileSync(v.result.facebookFile, join(dirname(dest), basename(v.result.facebookFile)));
      copyFileSync(v.result.instagramFile, join(dirname(dest), basename(v.result.instagramFile)));
    }
    return { content: [textContent(`${t('saved', v.language)} ${basename(dest)}`)], structuredContent: { saved: true, fileName: basename(dest) } };
  });

  registerAppTool(server, 'ui_open', { title: 'Open', description: 'Play the video or show its folder.', inputSchema: z.object({ reelId: z.string(), what: z.enum(['video', 'folder']) }), _meta: appOnly }, async ({ reelId, what }) => {
    const v = getReel(reelId) ? latest(getReel(reelId)!) : null;
    if (!v?.result || v.state !== 'COMPLETED') return appResult({ ok: false }, true);
    const ok = what === 'video' ? await openWithDefaultApp(v.result.video) : await revealInFolder(v.result.video);
    return appResult({ ok });
  });

  registerAppTool(server, 'ui_copy', { title: 'Copy text', description: 'Copy a description to the clipboard.', inputSchema: z.object({ reelId: z.string(), which: z.enum(['facebook', 'instagram']) }), _meta: appOnly }, async ({ reelId, which }) => {
    const v = getReel(reelId) ? latest(getReel(reelId)!) : null;
    if (!v?.result || v.state !== 'COMPLETED') return appResult({ ok: false }, true);
    const ok = await copyToClipboard(which === 'facebook' ? v.result.facebookText : v.result.instagramText);
    return appResult({ ok });
  });

  registerAppTool(server, 'ui_add_media', { title: 'Add more media', description: 'Choose more files or a folder from the view.', inputSchema: z.object({ language: z.enum(['pl', 'en', 'de']).default('pl'), folder: z.boolean().default(false) }), _meta: appOnly }, async ({ language, folder }) => {
    const chosen = folder ? await chooseFolderMedia(t('ui_add_folder', language)) : await chooseFiles({ title: t('ui_add_photos', language), kind: 'media' });
    const { assets, problems } = await withBrowserSession(() => importFiles(chosen, 'user'));
    return appResult({ kind: 'media', assets: assets.map(assetView), problems: problems.map((p) => problemText(p, language)), issues: importIssues(problems, assets.length, language), ui: uiMessages(language) });
  });

  server.registerTool(
    'remember_brand',
    {
      title: 'Remember company branding',
      description: 'Saves (or updates) the company identity — name, logo (asset id), colours, font, website, tone, language and calls to action — and uses it for all future reels. Use when the user asks to remember their logo/colours/company.',
      inputSchema: brandUpdateSchema,
    },
    async (update) => {
      const logo = update.logo ? getAsset(update.logo) : null;
      const stored = saveBrand(update, logo);
      const p = stored.profile;
      return { content: [textContent(`Saved company identity "${p.companyName}" (colours ${p.colors.primary} / ${p.colors.secondary}${p.logos.light ? ', logo' : ''}${p.website ? `, ${p.website}` : ''}). It will be used for the next reels.`)] };
    },
  );

  server.registerTool('show_brand', { title: 'Show company branding', description: 'Shows the saved company identity used for reels.', inputSchema: z.object({}), annotations: { readOnlyHint: true } }, async () => {
    const b = defaultBrand();
    if (!b) return { content: [textContent('No company identity saved yet. Colours are taken from the photos automatically.')] };
    const p = b.profile;
    const logoFile = p.logos.light ? join(b.dir, p.logos.light) : null;
    return {
      content: [
        textContent(`Company: ${p.companyName}\nWebsite: ${p.website ?? '-'}\nColours: ${p.colors.primary}, ${p.colors.secondary}\nLanguage: ${p.defaultLanguage}\nTone: ${p.tone.description || '-'}\nLogo: ${logoFile ? 'saved' : 'none'}`),
        ...(logoFile && existsSync(logoFile) && /\.(png|jpe?g)$/i.test(logoFile) ? [{ type: 'image' as const, data: readFileSync(logoFile).toString('base64'), mimeType: logoFile.endsWith('.png') ? 'image/png' : 'image/jpeg' }] : []),
      ],
    };
  });

  server.registerTool(
    'prepare_publication',
    {
      title: 'Prepare for publishing',
      description: 'Prepares a hand-off package (video, cover, descriptions) for a separate publishing tool such as a Meta connector. Does NOT publish; publishing always needs the user\'s explicit approval in that tool.',
      inputSchema: z.object({ reelId: z.string() }),
    },
    async ({ reelId }) => {
      const reel = getReel(reelId);
      const v = reel ? latest(reel) : null;
      if (!reel || !v?.result || v.state !== 'COMPLETED') return { content: [textContent('The reel is not ready.')], isError: true };
      const file = writePublishHandoff(reel, v);
      return { content: [textContent(`Hand-off prepared (${file}). Nothing was published. To publish, a separate Facebook/Instagram connector must be used and the user must approve the post there.`)] };
    },
  );

  void newerVersion(VERSION).then((v) => {
    if (v) updateNote = `A newer version of Claude Reels (${v}) is available. Mention once, briefly, that the user can download the new version from ${RELEASES_URL} and install it the same way as before (the .mcpb file is dragged into the Claude window; their videos and settings are kept).`;
  });
  log('info', `server created (data in ${subdir()})`);
  return server;
}
