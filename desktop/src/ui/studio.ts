import { App } from '@modelcontextprotocol/ext-apps';

/** Chat view: progress → preview → Save / copy descriptions / ask for changes. */

interface Messages {
  [key: string]: string;
}
type JobState = 'IDLE' | 'VALIDATING' | 'PREPARING' | 'RENDERING' | 'VERIFYING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
interface Note {
  code: string;
  message: string;
}
interface ReelState {
  kind: 'reel';
  reelId: string;
  version: number;
  title: string;
  language: string;
  /** The single authoritative state; statusText is derived from it on the server. */
  state: JobState;
  statusText: string;
  progress: number;
  ready: boolean;
  warnings: Note[];
  corrections: Note[];
  ui: Messages;
  result: null | { durationSeconds: number; facebook: string; instagram: string; fileName: string; folderName: string; checked: boolean; coverThumb: string | null; previewBytes: number };
}
interface MediaState {
  kind: 'media';
  assets: Array<{ id: string; name: string; kind: string; thumb: string | null }>;
  problems: string[];
  issues?: Array<{ level: 'WARNING' | 'ERROR'; message: string }>;
  ui: Messages;
}

const TERMINAL: JobState[] = ['COMPLETED', 'FAILED', 'CANCELLED'];

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const app = new App({ name: 'Claude Reels', version: '0.3.2' }, {});
let current: ReelState | null = null;
let polling: ReturnType<typeof setTimeout> | null = null;
let previewFor = '';
let ui: Messages = {};
let summarySent = '';
let failures = 0;

function setText(id: string, text: string) {
  $(id).textContent = text;
}

function toast(text: string) {
  setText('toast', text);
  setTimeout(() => (($('toast').textContent === text) ? setText('toast', '') : undefined), 4000);
}

interface CallResult {
  data: Record<string, unknown>;
  text: string;
  isError: boolean;
}

/** Structured content, or the same data sent as JSON text (some hosts pass only the text on). */
export function resultData(r: { structuredContent?: unknown; content?: Array<{ type: string; text?: string }> }): Record<string, unknown> {
  if (r.structuredContent && typeof r.structuredContent === 'object') return r.structuredContent as Record<string, unknown>;
  const text = r.content?.find((c) => c.type === 'text')?.text?.trim() ?? '';
  if (text.startsWith('{')) {
    try {
      return JSON.parse(text) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return {};
}

/** A call that never answers is abandoned after a while and simply asked again (never a failure). */
async function call(name: string, args: Record<string, unknown>, waitMs = 30_000): Promise<CallResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const r = await Promise.race([
      app.callServerTool({ name, arguments: args }),
      new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error('no answer')), waitMs))),
    ]);
    const text = r.content?.find((c) => c.type === 'text');
    return { data: resultData(r as never), text: text && 'text' in text ? String(text.text) : '', isError: Boolean(r.isError) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function labels() {
  setText('save', ui.ui_save ?? 'Save');
  setText('play', ui.ui_open ?? 'Play');
  setText('folder', ui.ui_show_folder ?? 'Folder');
  setText('fb-label', ui.ui_facebook ?? 'Facebook');
  setText('ig-label', ui.ui_instagram ?? 'Instagram');
  document.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach((b) => (b.textContent = ui.ui_copy ?? 'Copy'));
  ($('change-input') as HTMLInputElement).placeholder = ui.ui_change_placeholder ?? '';
  setText('change-send', ui.ui_change_send ?? 'Change');
  setText('media-more', ui.ui_add_photos ?? 'Add');
  setText('media-title', ui.ui_selected ?? '');
  setText('media-folder', ui.ui_add_folder ?? 'Folder');
}

function renderMedia(s: MediaState) {
  ui = s.ui ?? ui;
  labels();
  $('media').hidden = false;
  const grid = $('media-grid');
  for (const a of s.assets) {
    const fig = document.createElement('figure');
    const img = document.createElement('img');
    if (a.thumb) img.src = a.thumb;
    img.alt = a.name;
    const cap = document.createElement('figcaption');
    cap.textContent = a.name;
    fig.append(img, cap);
    grid.append(fig);
  }
  $('media-problems').innerHTML = '';
  const issues = s.issues ?? s.problems.map((message) => ({ level: 'WARNING' as const, message }));
  for (const p of issues) {
    const el = document.createElement('p');
    el.className = p.level === 'ERROR' ? 'problem error' : 'problem';
    el.textContent = p.message;
    $('media-problems').append(el);
  }
}

async function loadPreview(s: ReelState) {
  const key = `${s.reelId}:${s.version}`;
  if (previewFor === key || !s.result) return;
  previewFor = key;
  const phone = $('phone');
  if (s.result.coverThumb) phone.innerHTML = `<img alt="" src="${s.result.coverThumb}">`;
  try {
    const chunk = 1_500_000;
    const parts: string[] = [];
    let total = s.result.previewBytes;
    for (let offset = 0; offset < total; offset += chunk) {
      const { data: r } = await call('ui_preview_chunk', { reelId: s.reelId, version: s.version, offset, length: chunk }, 60_000);
      if (typeof r.data !== 'string') throw new Error('no data');
      total = Number(r.total);
      parts.push(r.data);
    }
    // base64 chunks are multiples of 3 bytes (1.5 MB), so they concatenate cleanly.
    const video = document.createElement('video');
    video.src = `data:video/mp4;base64,${parts.join('')}`;
    video.controls = true;
    video.playsInline = true;
    video.loop = true;
    video.muted = true;
    video.autoplay = true;
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('video not playable'));
      setTimeout(() => reject(new Error('timeout')), 15000);
    });
    phone.innerHTML = '';
    phone.append(video);
    void video.play().catch(() => undefined);
  } catch {
    // Keep the cover image; "Play in video player" opens the full video.
  }
}

/** Older or newer state for the same version arriving late must not move the view backwards. */
function isStale(s: ReelState): boolean {
  if (!current || current.reelId !== s.reelId) return false;
  if (s.version < current.version) return true;
  return s.version === current.version && TERMINAL.includes(current.state) && !TERMINAL.includes(s.state);
}

function renderReel(s: ReelState) {
  if (isStale(s)) {
    if (current && !TERMINAL.includes(current.state)) schedulePoll();
    return;
  }
  current = s;
  ui = s.ui ?? ui;
  labels();
  $('reel').hidden = false;
  setText('title', s.title);
  setText('status', s.statusText);
  $('status').className = s.state === 'FAILED' ? 'status failed' : 'status';
  ($('bar-fill') as HTMLDivElement).style.width = `${Math.round(s.progress * 100)}%`;
  const terminal = TERMINAL.includes(s.state);
  const done = s.state === 'COMPLETED' && s.ready && s.result;
  $('bar').hidden = terminal;
  $('actions').hidden = !done;
  $('descs').hidden = !done;
  $('change').hidden = !terminal;
  if (!terminal) setText('spinner', `${Math.round(s.progress * 100)}%`);
  const notes = done ? [...(s.warnings ?? []), ...(s.corrections ?? []).filter((c) => c.code !== 'image-resized')] : [];
  $('notes').innerHTML = '';
  for (const n of notes) {
    const li = document.createElement('li');
    li.textContent = n.message;
    $('notes').append(li);
  }
  $('notes').hidden = notes.length === 0;
  $('notes-title').hidden = notes.length === 0;
  setText('notes-title', ui.ui_notes ?? '');
  if (done && s.result) {
    setText('status', `${s.statusText} (${s.result.durationSeconds.toFixed(1)} s)`);
    setText('fb', s.result.facebook);
    setText('ig', s.result.instagram);
    setText('note', ui.ui_ai_footage ?? '');
    void loadPreview(s);
    const summary = `Reel ${s.reelId} v${s.version} is shown to the user (${s.result.durationSeconds.toFixed(1)} s).`;
    if (summarySent !== summary) {
      summarySent = summary;
      void app.updateModelContext({ content: [{ type: 'text', text: summary }] }).catch(() => undefined);
    }
  }
  if (!terminal) schedulePoll();
}

/**
 * Asks the extension for the current state until the reel is finished. There is no time limit and
 * no giving up: an error or a missing answer only means "ask again" (a little later).
 */
function schedulePoll() {
  if (polling) clearTimeout(polling);
  const delay = failures === 0 ? 1000 : Math.min(5000, 1000 * 2 ** failures);
  polling = setTimeout(async () => {
    polling = null;
    if (!current || TERMINAL.includes(current.state)) return;
    try {
      const { data } = await call('ui_status', { reelId: current.reelId });
      if (data.kind === 'reel') {
        failures = 0;
        renderReel(data as unknown as ReelState);
        return; // renderReel schedules the next request while the reel is not finished
      }
      failures++;
    } catch {
      failures++;
    }
    // Several unanswered requests: say where the result will appear, and keep asking.
    if (failures >= 3) setText('status', ui.ui_result_in_chat ?? '');
    schedulePoll();
  }, delay);
}

function handle(structured: unknown) {
  const s = structured as ReelState | MediaState | undefined;
  if (!s || typeof s !== 'object') return;
  if (s.kind === 'reel') {
    renderReel(s);
    // Tell the server the view is visible (no system player fallback needed).
    void call('ui_status', { reelId: s.reelId })
      .then(({ data }) => (data.kind === 'reel' ? renderReel(data as unknown as ReelState) : undefined))
      .catch(() => undefined);
  } else if (s.kind === 'media') renderMedia(s);
}

app.ontoolresult = (result) => handle(result.structuredContent);

$('save').addEventListener('click', async () => {
  if (!current) return;
  const btn = $('save') as HTMLButtonElement;
  btn.disabled = true;
  try {
    const r = await call('save_reel', { reelId: current.reelId }, 30 * 60_000); // the Save window waits for the user
    if (r.data.saved) toast(`${ui.saved ?? 'Saved'} ${String(r.data.fileName ?? '')}`);
    else if (!r.isError && r.text && r.text !== 'cancelled') toast(r.text);
  } finally {
    btn.disabled = false;
  }
});
$('play').addEventListener('click', () => current && void call('ui_open', { reelId: current.reelId, what: 'video' }));
$('folder').addEventListener('click', () => current && void call('ui_open', { reelId: current.reelId, what: 'folder' }));
document.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach((b) =>
  b.addEventListener('click', async () => {
    if (!current?.result) return;
    const which = b.dataset.copy as 'facebook' | 'instagram';
    const text = which === 'facebook' ? current.result.facebook : current.result.instagram;
    try {
      await navigator.clipboard.writeText(text);
      toast(ui.copied ?? 'Copied');
    } catch {
      const r = await call('ui_copy', { reelId: current.reelId, which });
      if (r.data.ok) toast(ui.copied ?? 'Copied');
    }
  }),
);
const sendChange = async () => {
  const input = $('change-input') as HTMLInputElement;
  const text = input.value.trim();
  if (!text || !current) return;
  input.value = '';
  await app.sendMessage({ role: 'user', content: [{ type: 'text', text }] });
};
$('change-send').addEventListener('click', () => void sendChange());
$('change-input').addEventListener('keydown', (e) => {
  if ((e as KeyboardEvent).key === 'Enter') void sendChange();
});
const addMore = async (folder: boolean) => {
  const r = (await call('ui_add_media', { language: ui.__lang ?? 'pl', folder }, 30 * 60_000)).data as unknown as MediaState;
  if (r.kind === 'media') {
    renderMedia(r);
    if (r.assets.length) {
      await app.updateModelContext({ content: [{ type: 'text', text: `The user added more files in the view: ${r.assets.map((a) => `${a.id} (${a.kind} "${a.name}")`).join(', ')}` }] }).catch(() => undefined);
    }
  }
};
$('media-more').addEventListener('click', () => void addMore(false));
$('media-folder').addEventListener('click', () => void addMore(true));

void app.connect();
