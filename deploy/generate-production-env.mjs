import { randomBytes } from 'node:crypto';
import { openSync, writeFileSync, closeSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function randomHex() {
  return randomBytes(32).toString('hex');
}

function initialPassword() {
  return `Aa1!${randomBytes(18).toString('base64url')}`;
}

const GLOBAL_RUNTIME_IMAGES = {
  MYSQL_IMAGE: 'ghcr.io/frankfika/aicourse-runtime:mysql-8.0-7dcddc01',
  REDIS_IMAGE: 'ghcr.io/frankfika/aicourse-runtime:redis-7-alpine-6ab0b6e7',
  MINIO_IMAGE: 'ghcr.io/frankfika/aicourse-runtime:minio-2025-09-07-14cea493',
  MINIO_MC_IMAGE: 'ghcr.io/frankfika/aicourse-runtime:mc-2025-08-13-a7fe349e',
};

const TENCENT_RUNTIME_IMAGES = {
  MYSQL_IMAGE: 'docker.m.daocloud.io/library/mysql:8.0@sha256:7dcddc01f13bab2f15cde676d44d01f61fc9f99fe7785e86196dfc07d358ae2b',
  REDIS_IMAGE: 'docker.m.daocloud.io/library/redis:7-alpine@sha256:6ab0b6e7381779332f97b8ca76193e45b0756f38d4c0dcda72dbb3c32061ab99',
  MINIO_IMAGE: 'docker.m.daocloud.io/minio/minio:RELEASE.2025-09-07T16-13-09Z@sha256:14cea493d9a34af32f524e538b8346cf79f3321eff8e708c1e2960462bd8936e',
  MINIO_MC_IMAGE: 'docker.m.daocloud.io/minio/mc:RELEASE.2025-08-13T08-35-41Z@sha256:a7fe349ef4bd8521fb8497f55c6042871b2ae640607cf99d9bede5e9bdf11727',
};

export function generateProductionEnv({
  domain,
  adminEmail,
  studentEmail,
  imageSha,
  deploymentRegion = 'global',
  registryPrefix,
}) {
  if (!/^[a-z0-9.-]+$/i.test(domain) || domain.startsWith('.') || domain.endsWith('.')) {
    throw new Error('domain must be a valid DNS hostname');
  }
  for (const [name, email] of Object.entries({ adminEmail, studentEmail })) {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error(`${name} must be a valid email`);
  }
  if (adminEmail.toLowerCase() === studentEmail.toLowerCase()) {
    throw new Error('adminEmail and studentEmail must be different');
  }
  if (!/^[0-9a-f]{40}$/i.test(imageSha)) throw new Error('imageSha must be a full 40-character Git commit SHA');
  if (!['global', 'cn-tencent'].includes(deploymentRegion)) {
    throw new Error('deploymentRegion must be global or cn-tencent');
  }
  if (deploymentRegion === 'cn-tencent' && !registryPrefix) {
    throw new Error('registryPrefix is required for cn-tencent');
  }
  if (registryPrefix && !/^(?:ccr\.ccs\.tencentyun\.com|[a-z0-9.-]+\.tencentcloudcr\.com)\/[a-z0-9._/-]+$/i.test(registryPrefix)) {
    throw new Error('registryPrefix must be a Tencent TCR registry and namespace path');
  }

  const mysqlPassword = randomHex();
  const applicationPrefix = deploymentRegion === 'cn-tencent'
    ? registryPrefix
    : 'ghcr.io/frankfika';
  // The TCR namespace keeps the `enterprise-*` image names the production
  // release pipeline publishes; the global GHCR path uses the `aicourse-*`
  // packages that already live under the owner's registry namespace.
  const applicationImages = deploymentRegion === 'cn-tencent'
    ? { api: 'enterprise-api', web: 'enterprise-web' }
    : { api: 'secondplanet-api', web: 'secondplanet-web' };
  const runtimeImages = deploymentRegion === 'cn-tencent'
    ? TENCENT_RUNTIME_IMAGES
    : GLOBAL_RUNTIME_IMAGES;
  const values = {
    PUBLIC_URL: `https://${domain}`,
    DEPLOYMENT_REGION: deploymentRegion,
    WEB_BIND_ADDRESS: '127.0.0.1',
    WEB_PORT: '8088',
    MYSQL_MEMORY_LIMIT: '768m',
    REDIS_MEMORY_LIMIT: '256m',
    MINIO_MEMORY_LIMIT: '384m',
    MINIO_INIT_MEMORY_LIMIT: '128m',
    MIGRATION_MEMORY_LIMIT: '512m',
    API_MEMORY_LIMIT: '768m',
    WEB_MEMORY_LIMIT: '128m',
    API_IMAGE: `${applicationPrefix}/${applicationImages.api}:${imageSha}`,
    WEB_IMAGE: `${applicationPrefix}/${applicationImages.web}:${imageSha}`,
    ...runtimeImages,
    MYSQL_ROOT_PASSWORD: randomHex(),
    MYSQL_DATABASE: 'ai_academy',
    MYSQL_USER: 'ai_academy',
    MYSQL_PASSWORD: mysqlPassword,
    DATABASE_URL: `mysql://ai_academy:${mysqlPassword}@mysql:3306/ai_academy`,
    REDIS_PASSWORD: randomHex(),
    MINIO_ROOT_USER: 'aiacademy',
    MINIO_ROOT_PASSWORD: randomHex(),
    MINIO_BUCKET: 'ai-academy',
    MINIO_PRIVATE_BUCKET: 'ai-academy-private',
    STORAGE_PUBLIC_HOST: domain,
    STORAGE_PUBLIC_PORT: '443',
    STORAGE_PUBLIC_SSL: 'true',
    JWT_SECRET: randomHex(),
    AI_KEY_ENCRYPTION_KEY: randomHex(),
    BOOTSTRAP_DATA: 'true',
    ADMIN_EMAIL: adminEmail,
    ADMIN_INITIAL_PASSWORD: initialPassword(),
    SEED_STUDENT_EMAIL: studentEmail,
    SEED_STUDENT_PASSWORD: initialPassword(),
    GEMINI_API_KEY: '',
    GEMINI_MODEL: 'gemini-2.0-flash',
    AI_PERSONAL_COURSES_ENABLED: 'false',
    AI_PLATFORM_DAILY_BUDGET_USD: '10',
    AI_USER_DAILY_PLATFORM_TOKENS: '200000',
    AI_USER_DAILY_BYOK_TOKENS: '500000',
    AI_FEATURE_DAILY_BUDGET_RATIOS: JSON.stringify({
      course_plan: 0.15,
      lesson_content: 0.45,
      lesson_variant: 0.1,
      assessment_generate: 0.1,
      assessment_grade: 0.1,
      tutor: 0.1,
    }),
    AI_BUDGET_WARN_RATIO: '0.8',
    AI_BUDGET_STOP_RATIO: '1',
    AI_PROVIDER_TIMEOUT_MS: '60000',
    AI_PROVIDER_USAGE_GRACE_MS: '30000',
    AI_JOB_CONCURRENCY: '2',
    AI_JOB_USER_CONCURRENCY: '2',
    AI_JOB_SEMAPHORE_TTL_MS: '45000',
    AI_COURSE_PLAN_RESERVED_TOKENS: '12000',
    AI_COURSE_PLAN_RESERVED_COST_USD: '0.12',
    AI_BUDGET_RESERVATION_TTL_MS: '86400000',
    AI_JOB_DISPATCH_INTERVAL_MS: '1000',
    AI_JOB_ENQUEUE_LEASE_MS: '30000',
    AI_JOB_EXECUTION_LEASE_MS: '30000',
    AI_JOB_HEARTBEAT_INTERVAL_MS: '10000',
    AI_JOB_RECONCILE_AGE_MS: '60000',
    AI_JOB_QUEUE_PREFIX: 'aicourse',
    AI_WORKER_HEARTBEAT_INTERVAL_MS: '10000',
    AI_WORKER_HEARTBEAT_TTL_MS: '30000',
    AI_WORKER_MEMORY_LIMIT: '384m',
    AI_WORKER_CPU_LIMIT: '1.0',
    ENTERPRISE_NOTIFY_EMAIL: '',
    RESEND_API_KEY: '',
    MAIL_FROM: '',
    AUTH_PROVIDERS: 'email_password',
    AUTH_OAUTH_GOOGLE_CLIENT_ID: '',
    AUTH_OAUTH_GOOGLE_CLIENT_SECRET: '',
    AUTH_OAUTH_GOOGLE_REDIRECT_URI: '',
    AUTH_OAUTH_GITHUB_CLIENT_ID: '',
    AUTH_OAUTH_GITHUB_CLIENT_SECRET: '',
    AUTH_OAUTH_GITHUB_REDIRECT_URI: '',
  };
  return `${Object.entries(values).map(([key, value]) => `${key}=${value}`).join('\n')}\n`;
}

function argument(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function main() {
  const output = argument('output');
  const domain = argument('domain');
  const adminEmail = argument('admin-email');
  const studentEmail = argument('student-email');
  const imageSha = argument('image-sha');
  const deploymentRegion = argument('deployment-region') ?? 'global';
  const registryPrefix = argument('registry-prefix');
  if (!output || !domain || !adminEmail || !studentEmail || !imageSha) {
    throw new Error('required: --output --domain --admin-email --student-email --image-sha');
  }

  const content = generateProductionEnv({
    domain,
    adminEmail,
    studentEmail,
    imageSha,
    deploymentRegion,
    registryPrefix,
  });
  const descriptor = openSync(output, 'wx', 0o600);
  try {
    writeFileSync(descriptor, content, 'utf8');
  } finally {
    closeSync(descriptor);
  }
  console.info(`Production environment created with mode 0600: ${output}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
