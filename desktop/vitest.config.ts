import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['tests/unit/**/*.test.ts'], testTimeout: 60_000 } },
      // Real conversions/renders with the built extension (needs `npm run build`).
      { test: { name: 'integration', include: ['tests/integration/**/*.test.ts'], testTimeout: 900_000, hookTimeout: 900_000, fileParallelism: false } },
      // Packed extension + graphical workflow (needs `npm run build && npm run pack`).
      { test: { name: 'e2e', include: ['tests/e2e/**/*.test.ts'], testTimeout: 1_200_000, hookTimeout: 900_000, fileParallelism: false } },
    ],
  },
});
