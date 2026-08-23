import { randomBytes } from 'node:crypto';
import { openSync, writeFileSync, closeSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function randomHex() {
  return randomBytes(32).toString('hex');
}

function initialPassword() {
  return `Aa1!${randomBytes(18).toString('base64url')}`;
}

export function generateProductionEnv({ domain, adminEmail, studentEmail, imageSha }) {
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

  const mysqlPassword = randomHex();
  const values = {
    PUBLIC_URL: `https://${domain}`,
    WEB_BIND_ADDRESS: '127.0.0.1',
    WEB_PORT: '8088',
    MYSQL_MEMORY_LIMIT: '768m',
    REDIS_MEMORY_LIMIT: '256m',
    MINIO_MEMORY_LIMIT: '384m',
    MINIO_INIT_MEMORY_LIMIT: '128m',
    MIGRATION_MEMORY_LIMIT: '512m',
    API_MEMORY_LIMIT: '768m',
    WEB_MEMORY_LIMIT: '128m',
    API_IMAGE: `ghcr.io/secondplanet/enterprise-api:${imageSha}`,
    WEB_IMAGE: `ghcr.io/secondplanet/enterprise-web:${imageSha}`,
    MYSQL_ROOT_PASSWORD: randomHex(),
    MYSQL_DATABASE: 'ai_academy',
    MYSQL_USER: 'ai_academy',
    MYSQL_PASSWORD: mysqlPassword,
    DATABASE_URL: `mysql://ai_academy:${mysqlPassword}@mysql:3306/ai_academy`,
    REDIS_PASSWORD: randomHex(),
    MINIO_ROOT_USER: 'aiacademy',
    MINIO_ROOT_PASSWORD: randomHex(),
    MINIO_BUCKET: 'ai-academy',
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
  if (!output || !domain || !adminEmail || !studentEmail || !imageSha) {
    throw new Error('required: --output --domain --admin-email --student-email --image-sha');
  }

  const content = generateProductionEnv({ domain, adminEmail, studentEmail, imageSha });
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
