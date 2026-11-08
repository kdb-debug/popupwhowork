import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, 'src'), 'server-only': path.resolve(__dirname, 'tests/unit/empty.ts') } },
  test: { include: ['tests/unit/**/*.test.ts'], env: { QR_MASTER_KEY: 'a'.repeat(64), APP_SIGNING_KEY: 'b'.repeat(64) } },
});
