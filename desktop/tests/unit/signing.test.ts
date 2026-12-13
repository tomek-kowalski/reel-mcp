import { describe, expect, it } from 'vitest';
import { ARTIFACT_SIGNING_TSA, DEFAULT_TSA, SigningError, signingConfig, windowsPowerShellEnv } from '../../build/signing.ts';

describe('code-signing configuration', () => {
  it('defaults to unsigned development builds', () => {
    expect(signingConfig({}).mode).toBe('none');
    expect(signingConfig({ REELS_SIGNING_MODE: '' }).mode).toBe('none'); // unset GitHub variable
  });

  it('refuses to produce a release without signing or with a self-signed test certificate', () => {
    expect(() => signingConfig({ REELS_REQUIRE_TRUSTED: '1' })).toThrow(/must be signed/);
    expect(() => signingConfig({ REELS_REQUIRE_TRUSTED: '1', REELS_SIGNING_MODE: 'test-selfsigned', SIGNING_CERT_SHA1: 'AB' })).toThrow(/never be used for a release/);
  });

  it('requires the settings of each provider', () => {
    expect(() => signingConfig({ REELS_SIGNING_MODE: 'artifact-signing' })).toThrow(SigningError);
    expect(() => signingConfig({ REELS_SIGNING_MODE: 'azure-key-vault', AZURE_KEY_VAULT_URL: 'https://x.vault.azure.net' })).toThrow(/AZURE_KEY_VAULT_CERTIFICATE/);
    expect(() => signingConfig({ REELS_SIGNING_MODE: 'certificate-store' })).toThrow(/SIGNING_CERT_SHA1/);
    expect(() => signingConfig({ REELS_SIGNING_MODE: 'magic' })).toThrow(/Unknown/);
  });

  it('uses SHA-256 timestamp servers appropriate for the provider', () => {
    const a = signingConfig({ REELS_SIGNING_MODE: 'artifact-signing', ARTIFACT_SIGNING_ENDPOINT: 'https://weu.codesigning.azure.net/', ARTIFACT_SIGNING_ACCOUNT: 'acc', ARTIFACT_SIGNING_PROFILE: 'prof', REELS_REQUIRE_TRUSTED: '1' });
    expect(a).toMatchObject({ mode: 'artifact-signing', timestampUrl: ARTIFACT_SIGNING_TSA, requireTrusted: true });
    expect(signingConfig({ REELS_SIGNING_MODE: 'certificate-store', SIGNING_CERT_SHA1: 'AB' }).timestampUrl).toBe(DEFAULT_TSA);
    expect(signingConfig({ REELS_SIGNING_MODE: 'certificate-store', SIGNING_CERT_SHA1: 'AB', REELS_TIMESTAMP_URL: 'http://ts.example' }).timestampUrl).toBe('http://ts.example');
  });

  it('starts Windows PowerShell without a PowerShell 7 module path', () => {
    const env = windowsPowerShellEnv({ PSModulePath: 'C:\\Program Files\\PowerShell\\Modules', Path: 'x' });
    expect(env.PSModulePath).toBeUndefined();
    expect(env.Path).toBe('x');
  });
});
