import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);

test('only the one-shot migration entrypoint runs Prisma migrations', async () => {
  const [apiEntrypoint, migrationEntrypoint] = await Promise.all([
    readFile(new URL('deploy/api-entrypoint.sh', root), 'utf8'),
    readFile(new URL('deploy/migration-entrypoint.sh', root), 'utf8'),
  ]);

  assert.doesNotMatch(apiEntrypoint, /migrate deploy|bootstrap-production|seed-cms/);
  assert.match(apiEntrypoint, /dist\/src\/main\.js/);
  assert.match(migrationEntrypoint, /migrate deploy/);
  assert.match(migrationEntrypoint, /bootstrap-production/);
  assert.match(migrationEntrypoint, /seed-cms/);
  assert.doesNotMatch(migrationEntrypoint, /dist\/src\/(main|worker)\.js/);
});
test('production Compose gates API and worker on the migration job', async () => {
  const compose = await readFile(
    new URL('docker-compose.production.yml', root),
    'utf8',
  );

  assert.match(compose, /\n  migration:\n[\s\S]*?restart: "no"/);
  assert.match(compose, /entrypoint: \["migration-entrypoint"\]/);
  assert.match(
    compose,
    /\n  api:\n[\s\S]*?migration:\n\s+condition: service_completed_successfully/,
  );
  assert.match(
    compose,
    /\n  ai-worker:\n[\s\S]*?migration:\n\s+condition: service_completed_successfully/,
  );
  assert.match(compose, /AI_JOB_WORKER_ENABLED: "false"/);
  assert.match(compose, /AI_JOB_WORKER_ENABLED: "true"/);
  assert.match(compose, /dist\/src\/worker\.js/);
  assert.match(compose, /ai-worker:heartbeat/);
});
