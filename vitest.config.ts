import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['tests/unit/**/*.test.ts'], testTimeout: 20_000 } },
      // Need FFmpeg (bundled with Remotion) and Chrome Headless Shell (`reels setup`).
      { test: { name: 'integration', include: ['tests/integration/**/*.test.ts'], testTimeout: 600_000, hookTimeout: 300_000, fileParallelism: false } },
      // Full pipeline with Playwright Chromium (`reels setup --with-browsers`).
      { test: { name: 'e2e', include: ['tests/e2e/**/*.test.ts'], testTimeout: 1_200_000, hookTimeout: 300_000, fileParallelism: false } },
    ],
  },
});
