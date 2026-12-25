import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/data_integrity.test.mjs', 'node_modules/**', 'dist/**'],
  },
});
