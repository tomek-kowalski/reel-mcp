// Authenticode signing for the Windows installer and the executables it ships.
//
// Configuration comes only from the environment (GitHub Actions variables/secrets or a local shell);
// nothing secret is stored in the repository.
//
//   REELS_SIGNING_MODE          none | artifact-signing | azure-key-vault | certificate-store | test-selfsigned
//   REELS_TIMESTAMP_URL         RFC 3161 timestamp server (default depends on the mode)
//   REELS_SIGNING_SUBJECT       expected certificate subject (e.g. "CN=Firma Sp. z o.o., O=Firma Sp. z o.o., ...")
//   REELS_REQUIRE_TRUSTED=1     verification must chain to a trusted root (releases)
//
//   artifact-signing  (Microsoft Artifact Signing; Azure login via OIDC beforehand)
//     ARTIFACT_SIGNING_ENDPOINT   e.g. https://weu.codesigning.azure.net/
//     ARTIFACT_SIGNING_ACCOUNT    Artifact Signing account name
//     ARTIFACT_SIGNING_PROFILE    certificate profile name (Public Trust)
//     ARTIFACT_SIGNING_DLIB       optional path to Azure.CodeSigning.Dlib.dll (downloaded when missing)
//   azure-key-vault   (commercial OV/EV certificate in Azure Key Vault HSM; Azure login via OIDC beforehand)
//     AZURE_KEY_VAULT_URL, AZURE_KEY_VAULT_CERTIFICATE
//   certificate-store (commercial certificate exposed in the Windows store by the CA's HSM/cloud tool)
//     SIGNING_CERT_SHA1           certificate thumbprint
//   test-selfsigned   (CI self-test of the pipeline only; never accepted for releases)
//     SIGNING_CERT_SHA1
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export type SigningMode = 'none' | 'artifact-signing' | 'azure-key-vault' | 'certificate-store' | 'test-selfsigned';
const MODES: SigningMode[] = ['none', 'artifact-signing', 'azure-key-vault', 'certificate-store', 'test-selfsigned'];
export const ARTIFACT_SIGNING_TSA = 'http://timestamp.acs.microsoft.com';
export const DEFAULT_TSA = 'http://timestamp.digicert.com';
/** Pinned client versions (update deliberately). */
export const ARTIFACT_SIGNING_CLIENT_VERSION = '1.0.151';
export const AZURE_SIGN_TOOL_VERSION = '7.0.1';

export interface SigningConfig {
  mode: SigningMode;
  timestampUrl: string;
  expectedSubject: string | null;
  requireTrusted: boolean;
}

export class SigningError extends Error {}

export function signingConfig(env: NodeJS.ProcessEnv = process.env): SigningConfig {
  const mode = (env.REELS_SIGNING_MODE || 'none') as SigningMode; // unset or empty: unsigned development build
  if (!MODES.includes(mode)) throw new SigningError(`Unknown REELS_SIGNING_MODE "${mode}"`);
  const need = (names: string[]) => {
    const missing = names.filter((n) => !env[n]);
    if (missing.length) throw new SigningError(`Signing mode "${mode}" needs: ${missing.join(', ')}`);
  };
  if (mode === 'artifact-signing') need(['ARTIFACT_SIGNING_ENDPOINT', 'ARTIFACT_SIGNING_ACCOUNT', 'ARTIFACT_SIGNING_PROFILE']);
  if (mode === 'azure-key-vault') need(['AZURE_KEY_VAULT_URL', 'AZURE_KEY_VAULT_CERTIFICATE']);
  if (mode === 'certificate-store' || mode === 'test-selfsigned') need(['SIGNING_CERT_SHA1']);
  const requireTrusted = env.REELS_REQUIRE_TRUSTED === '1';
  if (requireTrusted && mode === 'test-selfsigned') throw new SigningError('A self-signed test certificate can never be used for a release');
  if (requireTrusted && mode === 'none') throw new SigningError('Releases must be signed: configure REELS_SIGNING_MODE (see desktop/docs/podpisywanie-kodu.md)');
  return {
    mode,
    timestampUrl: env.REELS_TIMESTAMP_URL ?? (mode === 'artifact-signing' ? ARTIFACT_SIGNING_TSA : DEFAULT_TSA),
    expectedSubject: env.REELS_SIGNING_SUBJECT ?? null,
    requireTrusted,
  };
}

function run(cmd: string, args: string[], opts: { shell?: boolean; env?: NodeJS.ProcessEnv } = {}): { code: number; out: string; stdout: string } {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, shell: opts.shell ?? false, timeout: 600_000, env: opts.env ?? process.env });
  return { code: r.status ?? -1, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, stdout: r.stdout ?? '' };
}

/**
 * Environment for Windows PowerShell 5.1. A PSModulePath inherited from PowerShell 7 (e.g. the
 * GitHub Actions "pwsh" step shell) makes 5.1 load incompatible modules, so built-in cmdlets such as
 * Get-AuthenticodeSignature fail; without it, 5.1 uses its own default module paths.
 */
export function windowsPowerShellEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const out = { ...env };
  for (const k of Object.keys(out)) if (k.toLowerCase() === 'psmodulepath') delete out[k];
  return out;
}

function ps(script: string): { code: number; out: string; stdout: string } {
  const enc = Buffer.from(`[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue';${script}`, 'utf16le').toString('base64');
  return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc], { env: windowsPowerShellEnv() });
}

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Newest x64 signtool.exe from the Windows SDK (present on GitHub Windows runners). */
export function findSigntool(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.SIGNTOOL && existsSync(env.SIGNTOOL)) return env.SIGNTOOL;
  const base = 'C:\\Program Files (x86)\\Windows Kits\\10\\bin';
  if (!existsSync(base)) return null;
  const versions = readdirSync(base)
    .filter((d) => /^10\./.test(d) && existsSync(join(base, d, 'x64', 'signtool.exe')))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return versions.length ? join(base, versions.at(-1)!, 'x64', 'signtool.exe') : null;
}

/** Downloads the pinned Artifact Signing client (NuGet) and returns the dlib path. */
export async function artifactSigningDlib(cacheDir: string, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  if (env.ARTIFACT_SIGNING_DLIB && existsSync(env.ARTIFACT_SIGNING_DLIB)) return env.ARTIFACT_SIGNING_DLIB;
  const dir = join(cacheDir, `artifact-signing-client-${ARTIFACT_SIGNING_CLIENT_VERSION}`);
  const find = (): string | null => {
    const walk = (d: string): string | null => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) {
          const r = walk(p);
          if (r) return r;
        } else if (e.name === 'Azure.CodeSigning.Dlib.dll' && /x64/i.test(d)) return p;
      }
      return null;
    };
    return existsSync(dir) ? walk(dir) : null;
  };
  const cached = find();
  if (cached) return cached;
  mkdirSync(dir, { recursive: true });
  const url = `https://api.nuget.org/v3-flatcontainer/microsoft.artifactsigning.client/${ARTIFACT_SIGNING_CLIENT_VERSION}/microsoft.artifactsigning.client.${ARTIFACT_SIGNING_CLIENT_VERSION}.nupkg`;
  const res = await fetch(url);
  if (!res.ok) throw new SigningError(`Could not download the Artifact Signing client (${res.status})`);
  const pkg = join(dir, 'client.zip');
  writeFileSync(pkg, Buffer.from(await res.arrayBuffer()));
  const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
  const r = run(tar, ['-xf', pkg, '-C', dir]);
  if (r.code !== 0) throw new SigningError(`Could not unpack the Artifact Signing client: ${r.out}`);
  const dlib = find();
  if (!dlib) throw new SigningError('Azure.CodeSigning.Dlib.dll not found in the Artifact Signing client package');
  return dlib;
}

export interface SignatureInfo {
  file: string;
  status: string;
  subject: string | null;
  thumbprint: string | null;
  timestamped: boolean;
  digest: string | null;
}

/** Reads Authenticode signature details (PowerShell; digest via signtool when available). */
export function inspect(file: string): SignatureInfo {
  const r = ps(`$s = Get-AuthenticodeSignature -LiteralPath ${q(file)}; [pscustomobject]@{ status = [string]$s.Status; subject = $s.SignerCertificate.Subject; thumbprint = $s.SignerCertificate.Thumbprint; timestamped = [bool]$s.TimeStamperCertificate } | ConvertTo-Json -Compress`);
  if (r.code !== 0) throw new SigningError(`Cannot read signature of ${file}: ${r.out}`);
  const j = JSON.parse(r.stdout.trim()) as { status: string; subject: string | null; thumbprint: string | null; timestamped: boolean };
  let digest: string | null = null;
  const signtool = findSigntool();
  if (signtool && j.status !== 'NotSigned') {
    const v = run(signtool, ['verify', '/pa', '/v', file]);
    digest = /Hash of file \((sha\d+)\)/i.exec(v.out)?.[1]?.toLowerCase() ?? null;
  }
  return { file, ...j, digest };
}

/** Signs one file with the configured provider (SHA-256, RFC 3161 timestamp). */
export async function signFile(file: string, cfg: SigningConfig, cacheDir: string, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const abs = resolve(file);
  if (cfg.mode === 'none') throw new SigningError('Signing is not configured');
  if (cfg.mode === 'artifact-signing') {
    const signtool = findSigntool(env);
    if (!signtool) throw new SigningError('signtool.exe (Windows SDK) is required for Artifact Signing');
    const dlib = await artifactSigningDlib(cacheDir, env);
    const metadata = join(cacheDir, 'artifact-signing-metadata.json');
    writeFileSync(metadata, JSON.stringify({ Endpoint: env.ARTIFACT_SIGNING_ENDPOINT, CodeSigningAccountName: env.ARTIFACT_SIGNING_ACCOUNT, CertificateProfileName: env.ARTIFACT_SIGNING_PROFILE }));
    const r = run(signtool, ['sign', '/v', '/fd', 'SHA256', '/tr', cfg.timestampUrl, '/td', 'SHA256', '/dlib', dlib, '/dmdf', metadata, abs]);
    if (r.code !== 0) throw new SigningError(`Artifact Signing failed for ${abs}:\n${r.out.slice(-2000)}`);
    return;
  }
  if (cfg.mode === 'azure-key-vault') {
    const r = run('azuresigntool', ['sign', '-kvu', env.AZURE_KEY_VAULT_URL!, '-kvc', env.AZURE_KEY_VAULT_CERTIFICATE!, '-kvm', '-fd', 'sha256', '-tr', cfg.timestampUrl, '-td', 'sha256', '-v', abs], { shell: process.platform === 'win32' });
    if (r.code !== 0) throw new SigningError(`AzureSignTool failed for ${abs}:\n${r.out.slice(-2000)}`);
    return;
  }
  // certificate-store / test-selfsigned
  const thumb = env.SIGNING_CERT_SHA1!.replace(/\s/g, '').toUpperCase();
  const signtool = findSigntool(env);
  if (signtool) {
    const r = run(signtool, ['sign', '/v', '/fd', 'SHA256', '/sha1', thumb, '/tr', cfg.timestampUrl, '/td', 'SHA256', abs]);
    if (r.code !== 0) throw new SigningError(`signtool failed for ${abs}:\n${r.out.slice(-2000)}`);
    return;
  }
  const r = ps(`$c = Get-ChildItem Cert:\\CurrentUser\\My, Cert:\\LocalMachine\\My | Where-Object { $_.Thumbprint -eq ${q(thumb)} } | Select-Object -First 1; if (-not $c) { throw 'certificate not found' }; $s = Set-AuthenticodeSignature -LiteralPath ${q(abs)} -Certificate $c -HashAlgorithm SHA256 -TimestampServer ${q(cfg.timestampUrl)}; if (-not $s.SignerCertificate) { throw $s.StatusMessage }`);
  if (r.code !== 0) throw new SigningError(`Set-AuthenticodeSignature failed for ${abs}:\n${r.out.slice(-2000)}`);
}

export interface VerifyResult {
  ok: boolean;
  problems: string[];
  files: SignatureInfo[];
}

/**
 * Verifies signatures: present, SHA-256, timestamped, from the expected publisher and (for releases)
 * chaining to a trusted root. Test-mode signatures from an untrusted self-signed root are accepted
 * only when REELS_REQUIRE_TRUSTED is not set.
 */
export function verifyFiles(files: string[], cfg: SigningConfig, env: NodeJS.ProcessEnv = process.env): VerifyResult {
  const problems: string[] = [];
  const infos = files.map((f) => inspect(f));
  const thumb = env.SIGNING_CERT_SHA1?.replace(/\s/g, '').toUpperCase() ?? null;
  for (const i of infos) {
    const name = i.file;
    if (i.status === 'NotSigned') {
      problems.push(`${name}: not signed`);
      continue;
    }
    const trusted = i.status === 'Valid';
    const acceptableTest = !cfg.requireTrusted && cfg.mode === 'test-selfsigned' && i.status === 'UnknownError' && i.thumbprint === thumb;
    if (!trusted && !acceptableTest) problems.push(`${name}: signature status ${i.status}`);
    if (!i.timestamped) problems.push(`${name}: no trusted timestamp`);
    if (i.digest && i.digest !== 'sha256') problems.push(`${name}: digest ${i.digest}, expected sha256`);
    if (cfg.expectedSubject && i.subject !== cfg.expectedSubject && !(i.subject ?? '').startsWith('CN=OpenJS Foundation') && !/Google|Microsoft/.test(i.subject ?? '')) {
      problems.push(`${name}: signed by "${i.subject}", expected "${cfg.expectedSubject}"`);
    }
  }
  return { ok: problems.length === 0, problems, files: infos };
}

/** Portable executables (.exe/.dll) below a folder. */
export function peFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(exe|dll)$/i.test(e.name) && statSync(p).size > 0) out.push(p);
    }
  };
  walk(dir);
  return out.sort();
}

/** A DLL whose file format the Windows signing interface cannot handle (not an auth/network problem). */
export function isUnsignableFormat(message: string): boolean {
  return /keine zul.ssige Win32|not a valid Win32|0x800700C1|bad exe format|SignerSign\(\) failed.*0x80070057/i.test(message);
}

export interface SignFolderResult {
  signed: string[];
  /** Third-party DLLs that cannot carry an Authenticode signature (reported, never .exe files). */
  skipped: Array<{ file: string; reason: string }>;
}

/**
 * Signs every executable in a folder that has no valid signature yet (third-party signatures are
 * kept). Executables (.exe) must be signable; a .dll that is technically unsignable is reported.
 */
export async function signUnsignedIn(dir: string, cfg: SigningConfig, cacheDir: string, log: (m: string) => void = console.log): Promise<SignFolderResult> {
  const result: SignFolderResult = { signed: [], skipped: [] };
  for (const f of peFiles(dir)) {
    const i = inspect(f);
    if (i.status === 'Valid') continue; // e.g. node.exe (OpenJS Foundation) keeps its own signature
    try {
      await signFile(f, cfg, cacheDir);
      result.signed.push(f);
      log(`  signed ${f.slice(dir.length + 1)}`);
    } catch (e) {
      const msg = (e as Error).message;
      if (/\.dll$/i.test(f) && isUnsignableFormat(msg)) {
        result.skipped.push({ file: f, reason: 'file format cannot carry an Authenticode signature' });
        log(`  skipped ${f.slice(dir.length + 1)} (format cannot be signed)`);
      } else throw e;
    }
  }
  return result;
}
