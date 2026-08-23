import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function parseEnv(source) {
  const values = {};
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator < 1) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

export function validateProductionEnv(env) {
  const errors = [];
  const required = [
    'PUBLIC_URL', 'DEPLOYMENT_REGION', 'API_IMAGE', 'WEB_IMAGE',
    'MYSQL_IMAGE', 'REDIS_IMAGE', 'MINIO_IMAGE', 'MINIO_MC_IMAGE',
    'MYSQL_ROOT_PASSWORD', 'MYSQL_PASSWORD', 'DATABASE_URL',
    'REDIS_PASSWORD', 'MINIO_ROOT_USER', 'MINIO_ROOT_PASSWORD', 'STORAGE_PUBLIC_HOST',
    'STORAGE_PUBLIC_PORT', 'STORAGE_PUBLIC_SSL', 'JWT_SECRET',
    'AI_KEY_ENCRYPTION_KEY', 'ADMIN_EMAIL', 'ADMIN_INITIAL_PASSWORD',
    'AI_PLATFORM_DAILY_BUDGET_USD', 'AI_FEATURE_DAILY_BUDGET_RATIOS',
    'SEED_STUDENT_EMAIL', 'SEED_STUDENT_PASSWORD', 'AUTH_PROVIDERS',
  ];
  for (const key of required) {
    if (!env[key]) errors.push(`${key} is required`);
  }
  if (env.AI_PLATFORM_DAILY_BUDGET_USD && (!Number.isFinite(Number(env.AI_PLATFORM_DAILY_BUDGET_USD)) || Number(env.AI_PLATFORM_DAILY_BUDGET_USD) <= 0)) {
    errors.push('AI_PLATFORM_DAILY_BUDGET_USD must be a positive number');
  }
  const aiPersonalCoursesEnabled = ['true', '1'].includes((env.AI_PERSONAL_COURSES_ENABLED ?? '').toLowerCase());
  const aiOpsWebhook = env.AI_OPS_ALERT_WEBHOOK || env.AI_OPERATIONS_ALERT_WEBHOOK_URL;
  if (aiPersonalCoursesEnabled && !aiOpsWebhook) {
    errors.push('AI_OPS_ALERT_WEBHOOK is required when AI personal courses are enabled');
  }
  if (aiOpsWebhook) {
    try {
      if (new URL(aiOpsWebhook).protocol !== 'https:') errors.push('AI_OPS_ALERT_WEBHOOK must use HTTPS');
    } catch {
      errors.push('AI_OPS_ALERT_WEBHOOK must be a valid absolute URL');
    }
  }
  if (env.AI_FEATURE_DAILY_BUDGET_RATIOS) {
    try {
      const ratios = JSON.parse(env.AI_FEATURE_DAILY_BUDGET_RATIOS);
      const expected = ['course_plan', 'lesson_content', 'lesson_variant', 'assessment_generate', 'assessment_grade', 'tutor'];
      if (Object.keys(ratios).sort().join(',') !== expected.sort().join(',')) {
        errors.push('AI_FEATURE_DAILY_BUDGET_RATIOS must contain exactly the supported feature keys');
      } else if (Object.values(ratios).some((value) => typeof value !== 'number' || value < 0)) {
        errors.push('AI_FEATURE_DAILY_BUDGET_RATIOS values must be non-negative numbers');
      } else if (Math.abs(Object.values(ratios).reduce((sum, value) => sum + value, 0) - 1) > 1e-9) {
        errors.push('AI_FEATURE_DAILY_BUDGET_RATIOS values must sum to 1');
      }
    } catch {
      errors.push('AI_FEATURE_DAILY_BUDGET_RATIOS must be valid JSON');
    }
  }
  const positiveIntegerKeys = [
    'AI_JOB_CONCURRENCY',
    'AI_JOB_USER_CONCURRENCY',
    'AI_JOB_SEMAPHORE_TTL_MS',
    'AI_COURSE_PLAN_RESERVED_TOKENS',
    'AI_BUDGET_RESERVATION_TTL_MS',
    'AI_JOB_DISPATCH_INTERVAL_MS',
    'AI_JOB_ENQUEUE_LEASE_MS',
    'AI_JOB_EXECUTION_LEASE_MS',
    'AI_JOB_HEARTBEAT_INTERVAL_MS',
    'AI_JOB_RECONCILE_AGE_MS',
    'AI_WORKER_HEARTBEAT_INTERVAL_MS',
    'AI_WORKER_HEARTBEAT_TTL_MS',
  ];
  for (const key of positiveIntegerKeys) {
    if (env[key] && (!/^\d+$/.test(env[key]) || Number(env[key]) < 1)) {
      errors.push(`${key} must be a positive integer`);
    }
  }
  if (env.AI_COURSE_PLAN_RESERVED_COST_USD &&
    (!Number.isFinite(Number(env.AI_COURSE_PLAN_RESERVED_COST_USD)) || Number(env.AI_COURSE_PLAN_RESERVED_COST_USD) < 0)) {
    errors.push('AI_COURSE_PLAN_RESERVED_COST_USD must be a non-negative number');
  }
  if (
    env.AI_JOB_HEARTBEAT_INTERVAL_MS &&
    env.AI_JOB_EXECUTION_LEASE_MS &&
    Number(env.AI_JOB_HEARTBEAT_INTERVAL_MS) >= Number(env.AI_JOB_EXECUTION_LEASE_MS)
  ) {
    errors.push('AI_JOB_HEARTBEAT_INTERVAL_MS must be lower than AI_JOB_EXECUTION_LEASE_MS');
  }
  if (
    env.AI_WORKER_HEARTBEAT_INTERVAL_MS &&
    env.AI_WORKER_HEARTBEAT_TTL_MS &&
    Number(env.AI_WORKER_HEARTBEAT_INTERVAL_MS) >= Number(env.AI_WORKER_HEARTBEAT_TTL_MS)
  ) {
    errors.push('AI_WORKER_HEARTBEAT_INTERVAL_MS must be lower than AI_WORKER_HEARTBEAT_TTL_MS');
  }
  if (
    env.AI_JOB_HEARTBEAT_INTERVAL_MS &&
    env.AI_JOB_SEMAPHORE_TTL_MS &&
    Number(env.AI_JOB_HEARTBEAT_INTERVAL_MS) >= Number(env.AI_JOB_SEMAPHORE_TTL_MS)
  ) {
    errors.push('AI_JOB_HEARTBEAT_INTERVAL_MS must be lower than AI_JOB_SEMAPHORE_TTL_MS');
  }
  if (env.AI_JOB_QUEUE_PREFIX && !/^[a-z0-9_-]+$/i.test(env.AI_JOB_QUEUE_PREFIX)) {
    errors.push('AI_JOB_QUEUE_PREFIX may contain only letters, numbers, underscore, and hyphen');
  }

  const placeholderPattern = /replace-with|example\.com|your-domain|changeme|password123/i;
  for (const [key, value] of Object.entries(env)) {
    if (value && placeholderPattern.test(value)) errors.push(`${key} still contains a placeholder value`);
  }

  let publicUrl;
  try {
    publicUrl = new URL(env.PUBLIC_URL);
    if (publicUrl.protocol !== 'https:') errors.push('PUBLIC_URL must use HTTPS');
    if (publicUrl.username || publicUrl.password || publicUrl.search || publicUrl.hash || publicUrl.pathname !== '/') {
      errors.push('PUBLIC_URL must be an origin without credentials, path, query, or fragment');
    }
  } catch {
    errors.push('PUBLIC_URL must be a valid absolute URL');
  }

  if (publicUrl) {
    if (env.STORAGE_PUBLIC_HOST !== publicUrl.hostname) errors.push('STORAGE_PUBLIC_HOST must match the PUBLIC_URL hostname');
    const expectedPort = publicUrl.port || '443';
    if (env.STORAGE_PUBLIC_PORT !== expectedPort) errors.push(`STORAGE_PUBLIC_PORT must be ${expectedPort} for PUBLIC_URL`);
    if (env.STORAGE_PUBLIC_SSL !== 'true') errors.push('STORAGE_PUBLIC_SSL must be true in production');
  }

  try {
    const databaseUrl = new URL(env.DATABASE_URL);
    if (databaseUrl.protocol !== 'mysql:') errors.push('DATABASE_URL must use the mysql protocol');
    const expectedUser = env.MYSQL_USER || 'ai_academy';
    const expectedDatabase = env.MYSQL_DATABASE || 'ai_academy';
    if (decodeURIComponent(databaseUrl.username) !== expectedUser) {
      errors.push('DATABASE_URL username must match MYSQL_USER');
    }
    if (decodeURIComponent(databaseUrl.password) !== env.MYSQL_PASSWORD) errors.push('DATABASE_URL password must match MYSQL_PASSWORD');
    if (databaseUrl.hostname !== 'mysql') errors.push('DATABASE_URL hostname must be mysql for the production Compose stack');
    if (decodeURIComponent(databaseUrl.pathname.slice(1)) !== expectedDatabase) {
      errors.push('DATABASE_URL database name must match MYSQL_DATABASE');
    }
  } catch {
    errors.push('DATABASE_URL must be a valid MySQL URL');
  }

  for (const key of ['MYSQL_ROOT_PASSWORD', 'REDIS_PASSWORD', 'MINIO_ROOT_PASSWORD', 'JWT_SECRET', 'AI_KEY_ENCRYPTION_KEY']) {
    if (env[key] && env[key].length < 32) errors.push(`${key} must contain at least 32 characters`);
  }
  if (env.AI_KEY_ENCRYPTION_KEY && !/^[a-f0-9]{64}$/i.test(env.AI_KEY_ENCRYPTION_KEY)) {
    errors.push('AI_KEY_ENCRYPTION_KEY must be exactly 64 hexadecimal characters');
  }
  const strongPasswordPattern = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/;
  for (const key of ['ADMIN_INITIAL_PASSWORD', 'SEED_STUDENT_PASSWORD']) {
    if (env[key] && env[key].length < 16) errors.push(`${key} must contain at least 16 characters`);
    if (env[key] && !strongPasswordPattern.test(env[key])) {
      errors.push(`${key} must contain uppercase, lowercase, number, and symbol characters`);
    }
  }
  if (env.ADMIN_INITIAL_PASSWORD && env.ADMIN_INITIAL_PASSWORD === env.SEED_STUDENT_PASSWORD) {
    errors.push('ADMIN_INITIAL_PASSWORD and SEED_STUDENT_PASSWORD must be different');
  }
  for (const key of ['ADMIN_EMAIL', 'SEED_STUDENT_EMAIL']) {
    if (env[key] && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(env[key])) errors.push(`${key} must be a valid email address`);
  }
  if (env.ADMIN_EMAIL && env.SEED_STUDENT_EMAIL && env.ADMIN_EMAIL.toLowerCase() === env.SEED_STUDENT_EMAIL.toLowerCase()) {
    errors.push('ADMIN_EMAIL and SEED_STUDENT_EMAIL must be different');
  }
  if (env.ENTERPRISE_NOTIFY_EMAIL && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(env.ENTERPRISE_NOTIFY_EMAIL)) {
    errors.push('ENTERPRISE_NOTIFY_EMAIL must be a valid email address');
  }
  if (Boolean(env.RESEND_API_KEY) !== Boolean(env.MAIL_FROM)) {
    errors.push('RESEND_API_KEY and MAIL_FROM must be configured together');
  }
  if (env.RESEND_API_KEY && !env.RESEND_API_KEY.startsWith('re_')) {
    errors.push('RESEND_API_KEY must start with re_');
  }
  if (env.MAIL_FROM && !/@[^\s>]+/.test(env.MAIL_FROM)) {
    errors.push('MAIL_FROM must contain a valid sender email address');
  }
  if (env.WEB_BIND_ADDRESS && env.WEB_BIND_ADDRESS !== '127.0.0.1') {
    errors.push('WEB_BIND_ADDRESS must remain 127.0.0.1 behind the host reverse proxy');
  }
  if (env.WEB_PORT && (!/^\d+$/.test(env.WEB_PORT) || Number(env.WEB_PORT) < 1 || Number(env.WEB_PORT) > 65535)) {
    errors.push('WEB_PORT must be an integer between 1 and 65535');
  }
  if (!['global', 'cn-tencent'].includes(env.DEPLOYMENT_REGION)) {
    errors.push('DEPLOYMENT_REGION must be global or cn-tencent');
  }
  const globalPatterns = {
    API_IMAGE: /^ghcr\.io\/secondplanet\/enterprise-api:([a-f0-9]{40})$/i,
    WEB_IMAGE: /^ghcr\.io\/secondplanet\/enterprise-web:([a-f0-9]{40})$/i,
  };
  const tencentRegistry = '(?:ccr\\.ccs\\.tencentyun\\.com|[a-z0-9.-]+\\.tencentcloudcr\\.com)';
  const imagePatterns = env.DEPLOYMENT_REGION === 'cn-tencent'
    ? {
        API_IMAGE: new RegExp(`^${tencentRegistry}/[a-z0-9._/-]+/enterprise-api:([a-f0-9]{40})$`, 'i'),
        WEB_IMAGE: new RegExp(`^${tencentRegistry}/[a-z0-9._/-]+/enterprise-web:([a-f0-9]{40})$`, 'i'),
      }
    : globalPatterns;
  for (const [key, pattern] of Object.entries(imagePatterns)) {
    if (env[key] && !pattern.test(env[key])) {
      errors.push(`${key} must reference the project image in GHCR with a full 40-character Git SHA tag`);
    }
  }
  const apiRevision = env.API_IMAGE?.match(imagePatterns.API_IMAGE)?.[1];
  const webRevision = env.WEB_IMAGE?.match(imagePatterns.WEB_IMAGE)?.[1];
  if (apiRevision && webRevision && apiRevision.toLowerCase() !== webRevision.toLowerCase()) {
    errors.push('API_IMAGE and WEB_IMAGE must use the same Git revision');
  }
  const expectedRuntimeImages = env.DEPLOYMENT_REGION === 'cn-tencent'
    ? {
        MYSQL_IMAGE: 'docker.m.daocloud.io/library/mysql:8.0@sha256:7dcddc01f13bab2f15cde676d44d01f61fc9f99fe7785e86196dfc07d358ae2b',
        REDIS_IMAGE: 'docker.m.daocloud.io/library/redis:7-alpine@sha256:6ab0b6e7381779332f97b8ca76193e45b0756f38d4c0dcda72dbb3c32061ab99',
        MINIO_IMAGE: 'docker.m.daocloud.io/minio/minio:RELEASE.2025-09-07T16-13-09Z@sha256:14cea493d9a34af32f524e538b8346cf79f3321eff8e708c1e2960462bd8936e',
        MINIO_MC_IMAGE: 'docker.m.daocloud.io/minio/mc:RELEASE.2025-08-13T08-35-41Z@sha256:a7fe349ef4bd8521fb8497f55c6042871b2ae640607cf99d9bede5e9bdf11727',
      }
    : {
        MYSQL_IMAGE: 'ghcr.io/secondplanet/enterprise-runtime:mysql-8.0-7dcddc01',
        REDIS_IMAGE: 'ghcr.io/secondplanet/enterprise-runtime:redis-7-alpine-6ab0b6e7',
        MINIO_IMAGE: 'ghcr.io/secondplanet/enterprise-runtime:minio-2025-09-07-14cea493',
        MINIO_MC_IMAGE: 'ghcr.io/secondplanet/enterprise-runtime:mc-2025-08-13-a7fe349e',
      };
  for (const [key, expected] of Object.entries(expectedRuntimeImages)) {
    if (env[key] && env[key] !== expected) errors.push(`${key} must match the pinned ${env.DEPLOYMENT_REGION} runtime image`);
  }

  const secrets = [
    'MYSQL_ROOT_PASSWORD', 'MYSQL_PASSWORD', 'REDIS_PASSWORD',
    'MINIO_ROOT_PASSWORD', 'JWT_SECRET', 'AI_KEY_ENCRYPTION_KEY',
  ].filter((key) => env[key]);
  for (let index = 0; index < secrets.length; index += 1) {
    for (let otherIndex = index + 1; otherIndex < secrets.length; otherIndex += 1) {
      const first = secrets[index];
      const second = secrets[otherIndex];
      if (env[first] === env[second]) errors.push(`${first} and ${second} must not reuse the same secret`);
    }
  }

  const providers = (env.AUTH_PROVIDERS || '').split(',').map((item) => item.trim()).filter(Boolean);
  const allowedProviders = new Set(['email_password', 'oauth.google', 'oauth.github']);
  for (const provider of providers) if (!allowedProviders.has(provider)) errors.push(`AUTH_PROVIDERS contains unsupported provider: ${provider}`);
  if (!providers.includes('email_password')) errors.push('AUTH_PROVIDERS must include email_password');
  const callback = publicUrl ? `${publicUrl.origin}/auth/oauth/callback` : '';
  for (const [provider, prefix] of [['oauth.google', 'AUTH_OAUTH_GOOGLE'], ['oauth.github', 'AUTH_OAUTH_GITHUB']]) {
    if (!providers.includes(provider)) continue;
    for (const field of [`${prefix}_CLIENT_ID`, `${prefix}_CLIENT_SECRET`, `${prefix}_REDIRECT_URI`]) {
      if (!env[field]) errors.push(`${field} is required when ${provider} is enabled`);
    }
    if (env[`${prefix}_REDIRECT_URI`] && env[`${prefix}_REDIRECT_URI`] !== callback) {
      errors.push(`${prefix}_REDIRECT_URI must equal ${callback}`);
    }
  }
  return [...new Set(errors)];
}

function main() {
  const envPath = resolve(process.argv[2] || '.env.production');
  let source;
  try {
    source = readFileSync(envPath, 'utf8');
  } catch (error) {
    console.error(`Production environment validation failed: cannot read ${envPath}`);
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
    return;
  }
  const errors = validateProductionEnv(parseEnv(source));
  if (errors.length) {
    console.error(`Production environment validation failed (${errors.length}):`);
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
    return;
  }
  console.info(`Production environment is valid: ${envPath}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) main();
