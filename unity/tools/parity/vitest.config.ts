import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['unity/tools/parity/*.test.ts'] } });
