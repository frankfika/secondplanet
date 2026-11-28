import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'src/**/*.spec.{ts,tsx}'],
    // 限制 worker 数:vitest 与 API 端 jest 并行时内存峰值过高会让 CI runner
    // OOM(退出码 137)。根目录 test 脚本已改为串行执行各 workspace,
    // 这里再限制单个 workspace 内的并发,双重保险。
    maxWorkers: 2,
    minWorkers: 1,
  },
  esbuild: {
    jsx: 'automatic',
  },
});
