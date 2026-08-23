import assert from 'node:assert/strict';
import test from 'node:test';
import { parseEnv, validateProductionEnv } from './validate-production-env.mjs';
import { generateProductionEnv } from './generate-production-env.mjs';

function validEnv() {
  return {
    PUBLIC_URL: 'https://academy.example.test',
    DEPLOYMENT_REGION: 'global',
    WEB_BIND_ADDRESS: '127.0.0.1',
    WEB_PORT: '8088',
    API_IMAGE: 'ghcr.io/secondplanet/enterprise-api:e81b58ea75038b4ca42fcaf2a4c62424bea5644a',
    WEB_IMAGE: 'ghcr.io/secondplanet/enterprise-web:e81b58ea75038b4ca42fcaf2a4c62424bea5644a',
    MYSQL_IMAGE: 'ghcr.io/secondplanet/enterprise-runtime:mysql-8.0-7dcddc01',
    REDIS_IMAGE: 'ghcr.io/secondplanet/enterprise-runtime:redis-7-alpine-6ab0b6e7',
    MINIO_IMAGE: 'ghcr.io/secondplanet/enterprise-runtime:minio-2025-09-07-14cea493',
    MINIO_MC_IMAGE: 'ghcr.io/secondplanet/enterprise-runtime:mc-2025-08-13-a7fe349e',
    MYSQL_ROOT_PASSWORD: 'root-7A4b9C2d5E8f1G6h3J0k4L7m2N9p6Q',
    MYSQL_DATABASE: 'ai_academy',
    MYSQL_USER: 'ai_academy',
    MYSQL_PASSWORD: 'db-8B5c2D9e6F3a0G7h4J1k8L5m2N9p6Q3',
    DATABASE_URL: 'mysql://ai_academy:db-8B5c2D9e6F3a0G7h4J1k8L5m2N9p6Q3@mysql:3306/ai_academy',
    REDIS_PASSWORD: 'redis-9C6d3E0f7G4h1J8k5L2m9N6p3Q0r7S4',
    MINIO_ROOT_USER: 'aiacademy',
    MINIO_ROOT_PASSWORD: 'minio-1D8e5F2g9H6j3K0m7N4p1Q8r5S2t9U6',
    STORAGE_PUBLIC_HOST: 'academy.example.test',
    STORAGE_PUBLIC_PORT: '443',
    STORAGE_PUBLIC_SSL: 'true',
    JWT_SECRET: 'jwt-2E9f6A3b0C7d4E1f8A5b2C9d6E3f0A7b',
    AI_KEY_ENCRYPTION_KEY: '0123456789abcdef'.repeat(4),
    AI_PLATFORM_DAILY_BUDGET_USD: '10',
    AI_FEATURE_DAILY_BUDGET_RATIOS: JSON.stringify({
      course_plan: 0.15,
      lesson_content: 0.45,
      lesson_variant: 0.1,
      assessment_generate: 0.1,
      assessment_grade: 0.1,
      tutor: 0.1,
    }),
    ADMIN_EMAIL: 'admin@example.test',
    ADMIN_INITIAL_PASSWORD: 'AdminInitial-4X7y2Z9w!',
    SEED_STUDENT_EMAIL: 'student@example.test',
    SEED_STUDENT_PASSWORD: 'StudentInitial-6Q3r8T1u!',
    AUTH_PROVIDERS: 'email_password',
    AI_JOB_CONCURRENCY: '2',
    AI_JOB_EXECUTION_LEASE_MS: '30000',
    AI_JOB_HEARTBEAT_INTERVAL_MS: '10000',
    AI_JOB_QUEUE_PREFIX: 'aicourse',
    AI_WORKER_HEARTBEAT_INTERVAL_MS: '10000',
    AI_WORKER_HEARTBEAT_TTL_MS: '30000',
  };
}

test('parseEnv supports comments and quoted values', () => {
  assert.deepEqual(parseEnv('# comment\nA=one\nB="two words"\nC=\'three\'\n'), {
    A: 'one',
    B: 'two words',
    C: 'three',
  });
});

test('accepts a complete production environment', () => {
  assert.deepEqual(validateProductionEnv(validEnv()), []);
});

test('rejects an encryption key that would disable AI key management at runtime', () => {
  const env = validEnv();
  env.AI_KEY_ENCRYPTION_KEY = 'not-hex-but-long-enough-to-pass-the-old-check';
  assert.ok(validateProductionEnv(env).includes(
    'AI_KEY_ENCRYPTION_KEY must be exactly 64 hexadecimal characters',
  ));
});

test('rejects an invalid AI budget and feature allocation', () => {
  const env = validEnv();
  env.AI_PLATFORM_DAILY_BUDGET_USD = '0';
  env.AI_FEATURE_DAILY_BUDGET_RATIOS = '{"course_plan":1}';
  const errors = validateProductionEnv(env);
  assert.ok(errors.includes('AI_PLATFORM_DAILY_BUDGET_USD must be a positive number'));
  assert.ok(errors.includes('AI_FEATURE_DAILY_BUDGET_RATIOS must contain exactly the supported feature keys'));
});

test('rejects invalid AI worker lease and heartbeat topology', () => {
  const env = validEnv();
  env.AI_JOB_CONCURRENCY = '0';
  env.AI_JOB_HEARTBEAT_INTERVAL_MS = '30000';
  env.AI_WORKER_HEARTBEAT_INTERVAL_MS = '30000';
  const errors = validateProductionEnv(env);
  assert.ok(errors.includes('AI_JOB_CONCURRENCY must be a positive integer'));
  assert.ok(errors.includes(
    'AI_JOB_HEARTBEAT_INTERVAL_MS must be lower than AI_JOB_EXECUTION_LEASE_MS',
  ));
  assert.ok(errors.includes(
    'AI_WORKER_HEARTBEAT_INTERVAL_MS must be lower than AI_WORKER_HEARTBEAT_TTL_MS',
  ));
});

test('requires an HTTPS AI ops webhook only when personal courses are enabled', () => {
  const disabled = validEnv();
  disabled.AI_PERSONAL_COURSES_ENABLED = 'false';
  assert.ok(!validateProductionEnv(disabled).some((error) => error.includes('AI_OPS_ALERT_WEBHOOK')));

  const enabled = validEnv();
  enabled.AI_PERSONAL_COURSES_ENABLED = 'true';
  assert.ok(validateProductionEnv(enabled).includes(
    'AI_OPS_ALERT_WEBHOOK is required when AI personal courses are enabled',
  ));
  enabled.AI_OPS_ALERT_WEBHOOK = 'http://alerts.invalid.test/hook';
  assert.ok(validateProductionEnv(enabled).includes('AI_OPS_ALERT_WEBHOOK must use HTTPS'));
  enabled.AI_OPS_ALERT_WEBHOOK = 'https://alerts.invalid.test/hook';
  assert.ok(!validateProductionEnv(enabled).some((error) => error.includes('AI_OPS_ALERT_WEBHOOK')));
});

test('rejects database identity mismatches', () => {
  const env = validEnv();
  env.DATABASE_URL = 'postgresql://other:wrong@db:5432/not_ai_academy';
  const errors = validateProductionEnv(env);
  assert.ok(errors.includes('DATABASE_URL must use the mysql protocol'));
  assert.ok(errors.includes('DATABASE_URL username must match MYSQL_USER'));
  assert.ok(errors.includes('DATABASE_URL hostname must be mysql for the production Compose stack'));
  assert.ok(errors.includes('DATABASE_URL database name must match MYSQL_DATABASE'));
});

test('rejects weak bootstrap passwords and reused infrastructure secrets', () => {
  const env = validEnv();
  env.ADMIN_INITIAL_PASSWORD = 'all-lowercase-password';
  env.REDIS_PASSWORD = env.MYSQL_ROOT_PASSWORD;
  const errors = validateProductionEnv(env);
  assert.ok(errors.includes(
    'ADMIN_INITIAL_PASSWORD must contain uppercase, lowercase, number, and symbol characters',
  ));
  assert.ok(errors.includes('MYSQL_ROOT_PASSWORD and REDIS_PASSWORD must not reuse the same secret'));
});

test('rejects mutable or mismatched application image tags', () => {
  const mutable = validEnv();
  mutable.API_IMAGE = 'ghcr.io/secondplanet/enterprise-api:main';
  assert.ok(validateProductionEnv(mutable).some((error) => error.startsWith('API_IMAGE must reference')));

  const mismatched = validEnv();
  mismatched.WEB_IMAGE = 'ghcr.io/secondplanet/enterprise-web:174f269000000000000000000000000000000000';
  assert.ok(validateProductionEnv(mismatched).includes('API_IMAGE and WEB_IMAGE must use the same Git revision'));
});

test('generates a complete, unique, deployable production environment', () => {
  const source = generateProductionEnv({
    domain: 'aicourse.49.234.25.35.sslip.io',
    adminEmail: 'admin@example.test',
    studentEmail: 'student@example.test',
    imageSha: 'e81b58ea75038b4ca42fcaf2a4c62424bea5644a',
  });
  const env = parseEnv(source);

  assert.deepEqual(validateProductionEnv(env), []);
  assert.equal(env.API_IMAGE.endsWith(':e81b58ea75038b4ca42fcaf2a4c62424bea5644a'), true);
  assert.notEqual(env.ADMIN_INITIAL_PASSWORD, env.SEED_STUDENT_PASSWORD);
  assert.equal(new Set([
    env.MYSQL_ROOT_PASSWORD,
    env.MYSQL_PASSWORD,
    env.REDIS_PASSWORD,
    env.MINIO_ROOT_PASSWORD,
    env.JWT_SECRET,
    env.AI_KEY_ENCRYPTION_KEY,
  ]).size, 6);
});

test('generates a Tencent deployment that rejects overseas application images', () => {
  const source = generateProductionEnv({
    domain: 'www.secondplanet.cc',
    adminEmail: 'admin@example.test',
    studentEmail: 'student@example.test',
    imageSha: 'e81b58ea75038b4ca42fcaf2a4c62424bea5644a',
    deploymentRegion: 'cn-tencent',
    registryPrefix: 'ccr.ccs.tencentyun.com/secondplanet-enterprise',
  });
  const env = parseEnv(source);
  assert.deepEqual(validateProductionEnv(env), []);
  assert.match(env.API_IMAGE, /^ccr\.ccs\.tencentyun\.com\//);
  assert.match(env.MYSQL_IMAGE, /^docker\.m\.daocloud\.io\//);

  env.API_IMAGE = 'ghcr.io/secondplanet/enterprise-api:e81b58ea75038b4ca42fcaf2a4c62424bea5644a';
  assert.ok(validateProductionEnv(env).some((error) => error.startsWith('API_IMAGE must reference')));
});
