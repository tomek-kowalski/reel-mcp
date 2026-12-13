import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { log } from './logger.ts';

/**
 * Native desktop actions with the operating system's own dialogs: choose files, save a file,
 * copy text, open a video or a folder. No custom file browser, no paths to type.
 */
interface Result {
  code: number;
  stdout: string;
}

function run(cmd: string, args: string[], input?: string, timeoutMs = 15 * 60_000): Promise<Result> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { windowsHide: false, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.stdout.on('data', (d: Buffer) => (stdout += d.toString('utf8')));
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString('utf8')));
    child.on('error', (e) => {
      clearTimeout(timer);
      log('warn', `${cmd} failed to start`, e);
      resolve({ code: -1, stdout: '' });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0 && stderr) log('warn', `${cmd} exited ${code}`, stderr.slice(0, 2000));
      resolve({ code: code ?? -1, stdout });
    });
    if (input !== undefined) child.stdin.end(input, 'utf8');
    else child.stdin.end();
  });
}

/** PowerShell with UTF-8 output; the script is passed Base64-encoded (no quoting problems). */
function powershell(script: string, input?: string): Promise<Result> {
  const prelude = '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; [Console]::InputEncoding = [System.Text.Encoding]::UTF8;';
  const encoded = Buffer.from(prelude + script, 'utf16le').toString('base64');
  return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], input);
}

const psString = (s: string) => `'${s.replace(/'/g, "''")}'`;

export const MEDIA_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif', 'heic', 'heif', 'tif', 'tiff', 'svg', 'mp4', 'mov', 'm4v', 'webm', 'avi', 'mkv', '3gp', 'mts', 'mp3', 'wav', 'm4a', 'aac', 'ogg'];

export interface PickOptions {
  title: string;
  multiple?: boolean;
  kind?: 'media' | 'image' | 'audio';
}

/** Opens the system "Open" dialog. Returns chosen paths (empty when cancelled). */
export async function chooseFiles(opts: PickOptions): Promise<string[]> {
  // Automated tests answer the dialog through the environment (never set in normal use).
  if (process.env.CLAUDE_REELS_TEST_PICK) return JSON.parse(process.env.CLAUDE_REELS_TEST_PICK) as string[];
  const exts = opts.kind === 'image' ? MEDIA_EXTENSIONS.slice(0, 12) : opts.kind === 'audio' ? ['mp3', 'wav', 'm4a', 'aac', 'ogg'] : MEDIA_EXTENSIONS;
  if (process.platform === 'win32') {
    const filter = `${opts.title}|${exts.map((e) => `*.${e}`).join(';')}|*|*.*`;
    const script = `
Add-Type -AssemblyName System.Windows.Forms
$owner = New-Object System.Windows.Forms.Form -Property @{TopMost=$true; ShowInTaskbar=$false; WindowState='Minimized'}
$d = New-Object System.Windows.Forms.OpenFileDialog
$d.Title = ${psString(opts.title)}
$d.Filter = ${psString(filter)}
$d.Multiselect = ${opts.multiple === false ? '$false' : '$true'}
$d.InitialDirectory = [Environment]::GetFolderPath('MyPictures')
if ($d.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { $d.FileNames | ForEach-Object { Write-Output $_ } }
$owner.Dispose()`;
    return lines((await powershell(script)).stdout);
  }
  if (process.platform === 'darwin') {
    const multi = opts.multiple === false ? '' : ' with multiple selections allowed';
    const script = `set theFiles to choose file with prompt ${JSON.stringify(opts.title)}${multi}
set out to ""
repeat with f in (theFiles as list)
set out to out & POSIX path of f & linefeed
end repeat
return out`;
    return lines((await run('osascript', ['-e', script])).stdout);
  }
  const r = await run('zenity', ['--file-selection', ...(opts.multiple === false ? [] : ['--multiple']), '--separator=\n', `--title=${opts.title}`]);
  return lines(r.stdout);
}

/** Opens the system folder picker; returns the media files inside (and one level of subfolders). */
export async function chooseFolderMedia(title: string): Promise<string[]> {
  let folder: string | null;
  if (process.env.CLAUDE_REELS_TEST_FOLDER) folder = process.env.CLAUDE_REELS_TEST_FOLDER;
  else if (process.platform === 'win32') {
    const script = `
Add-Type -AssemblyName System.Windows.Forms
$owner = New-Object System.Windows.Forms.Form -Property @{TopMost=$true; ShowInTaskbar=$false; WindowState='Minimized'}
$d = New-Object System.Windows.Forms.FolderBrowserDialog
$d.Description = ${psString(title)}
$d.UseDescriptionForTitle = $true
$d.SelectedPath = [Environment]::GetFolderPath('MyPictures')
if ($d.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $d.SelectedPath }
$owner.Dispose()`;
    folder = lines((await powershell(script)).stdout)[0] ?? null;
  } else if (process.platform === 'darwin') {
    folder = lines((await run('osascript', ['-e', `POSIX path of (choose folder with prompt ${JSON.stringify(title)})`])).stdout)[0] ?? null;
  } else {
    folder = lines((await run('zenity', ['--file-selection', '--directory', `--title=${title}`])).stdout)[0] ?? null;
  }
  return folder ? mediaFilesIn(folder) : [];
}

/** Media files in a folder and its direct subfolders, sorted by name. */
export function mediaFilesIn(folder: string): string[] {
  const out: string[] = [];
  const walk = (dir: string, depth: number) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory() && depth < 1 && !e.name.startsWith('.')) walk(p, depth + 1);
      else if (e.isFile() && MEDIA_EXTENSIONS.includes(extname(e.name).slice(1).toLowerCase())) out.push(p);
    }
  };
  walk(folder, 0);
  return out.sort((a, b) => a.localeCompare(b)).slice(0, 60);
}

/** Opens the system "Save as" dialog. Returns the chosen path or null. */
export async function chooseSavePath(title: string, suggestedPath: string): Promise<string | null> {
  if (process.env.CLAUDE_REELS_TEST_SAVE_DIR) return join(process.env.CLAUDE_REELS_TEST_SAVE_DIR, basename(suggestedPath));
  if (process.platform === 'win32') {
    const script = `
Add-Type -AssemblyName System.Windows.Forms
$owner = New-Object System.Windows.Forms.Form -Property @{TopMost=$true; ShowInTaskbar=$false; WindowState='Minimized'}
$d = New-Object System.Windows.Forms.SaveFileDialog
$d.Title = ${psString(title)}
$d.Filter = 'MP4|*.mp4'
$d.FileName = [System.IO.Path]::GetFileName(${psString(suggestedPath)})
$d.InitialDirectory = [System.IO.Path]::GetDirectoryName(${psString(suggestedPath)})
$d.OverwritePrompt = $true
if ($d.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $d.FileName }
$owner.Dispose()`;
    return lines((await powershell(script)).stdout)[0] ?? null;
  }
  if (process.platform === 'darwin') {
    const name = suggestedPath.split('/').pop() ?? 'reel.mp4';
    const r = await run('osascript', ['-e', `POSIX path of (choose file name with prompt ${JSON.stringify(title)} default name ${JSON.stringify(name)})`]);
    return lines(r.stdout)[0] ?? null;
  }
  const r = await run('zenity', ['--file-selection', '--save', '--confirm-overwrite', `--filename=${suggestedPath}`, `--title=${title}`]);
  return lines(r.stdout)[0] ?? null;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (process.env.CLAUDE_REELS_TEST_NO_OPEN) return true;
  if (process.platform === 'win32') return (await powershell('$t = [Console]::In.ReadToEnd(); Set-Clipboard -Value $t', text)).code === 0;
  if (process.platform === 'darwin') return (await run('pbcopy', [], text)).code === 0;
  const r = await run('xclip', ['-selection', 'clipboard'], text);
  return r.code === 0 || (await run('wl-copy', [], text)).code === 0;
}

/** Opens a file with its default application (video player). */
export async function openWithDefaultApp(path: string): Promise<boolean> {
  if (process.env.CLAUDE_REELS_TEST_NO_OPEN) return true;
  if (process.platform === 'win32') return (await powershell(`Start-Process -FilePath ${psString(path)}`)).code === 0;
  if (process.platform === 'darwin') return (await run('open', [path])).code === 0;
  return (await run('xdg-open', [path])).code === 0;
}

/** Shows the file selected in the file manager. */
export async function revealInFolder(path: string): Promise<boolean> {
  if (process.env.CLAUDE_REELS_TEST_NO_OPEN) return true;
  if (process.platform === 'win32') return (await run('explorer.exe', [`/select,${path}`])).code !== -1;
  if (process.platform === 'darwin') return (await run('open', ['-R', path])).code === 0;
  return (await run('xdg-open', [path.slice(0, path.lastIndexOf('/'))])).code === 0;
}

function lines(s: string): string[] {
  return s
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

