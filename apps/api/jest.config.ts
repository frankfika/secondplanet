import type { Config } from 'jest';

const config: Config = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  moduleFileExtensions: ['ts', 'js', 'json'],
  rootDir: 'src',
  testMatch: ['**/*.spec.ts'],
  moduleNameMapper: {
    '^@prisma/client$': '<rootDir>/../../../node_modules/@prisma/client',
  },
  transform: {
    // isolatedModules: ts-jest 只做转译,不做类型检查 —— 本 spec 因此失去类型层
    // 校验,必须由别处补上。类型检查的真实位置是 `pnpm lint` 里的
    // `tsc --noEmit -p tsconfig.json`(该 tsconfig 不 exclude spec,已实测通过)。
    // 注意:build 走的是 tsconfig.build.json,它 exclude 了 **/*spec.ts,
    // 所以 build 阶段根本不检查 spec,不能拿 build 当类型门禁。
    // 2026-11-28 实测: 单 spec 平均 18.8s → 8.2s,6 个 spec 79s → 38.5s。
    // 不开这个开关时 85 个 spec 的 API 套件在 CI 上逼近 quality job 的超时上限。
    '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json', isolatedModules: true }],
  },
  // 固定 2 个 worker:GitHub runner 4 核时默认会开 3 个 ts-jest worker,
  // 与 web 端 vitest 并行时内存峰值会把 runner 打到 OOM(退出码 137)。
  maxWorkers: 2,
  // Use separate DB for tests or mock Prisma entirely
  setupFilesAfterEnv: [],
  coverageDirectory: '../coverage',
  collectCoverageFrom: ['**/*.service.ts'],
};

export default config;
