import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    env: {
      KARAI_LOG_LEVEL: 'silent',
      KARAI_SESSION_SECRET: 'test-secret-value-that-is-long-enough',
    },
  },
});
