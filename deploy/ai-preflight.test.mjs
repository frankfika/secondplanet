import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);

test('ai-preflight.sh is executable and references the seven validation steps', async () => {
  const path = new URL('deploy/ai-preflight.sh', root);
  const info = await stat(path);
  // owner-execute bit must be set; otherwise ops will get a confusing "Permission denied"
  assert.ok((info.mode & 0o100) !== 0, 'ai-preflight.sh must be executable by owner');

  const source = await readFile(path, 'utf8');
  for (const label of [
    '1/7 路径与工具',
    '2/7 .env.production AI 双闸',
    '3/7 release 与镜像 SHA',
    '4/7 docker compose 状态',
    '5/7 AI Worker 健康',
    '6/7 DB AiRuntimeControl 状态',
    '7/7 /api/v1/ai-personal-courses/capabilities',
  ]) {
    assert.match(source, new RegExp(label), `missing step banner: ${label}`);
  }
  // refuse to silently pass when webhook is missing or non-HTTPS
  assert.match(source, /AI_OPS_ALERT_WEBHOOK must use HTTPS/);
  assert.match(source, /AI_OPS_ALERT_WEBHOOK 仍是占位 URL/);
  // dry-run guarantee: script must not call sed -i, redirect into .env, or run UPDATE
  assert.doesNotMatch(source, /sed\s+-i/);
  assert.doesNotMatch(source, />\s*"?\$\{?ENV_FILE/);
  assert.doesNotMatch(source, /\bUPDATE\b/i);
});

test('ai-runtime-control.sql is idempotent and audit-safe by default', async () => {
  const source = await readFile(new URL('deploy/ai-runtime-control.sql', root), 'utf8');

  // single-row singleton guarded by INSERT ... ON DUPLICATE KEY UPDATE
  assert.match(source, /INSERT INTO ai_runtime_controls[\s\S]*ON DUPLICATE KEY UPDATE/);
  // default state enables personal courses (kill switch closed)
  assert.match(source, /personal_courses_disabled\s*=\s*0/);
  // the dangerous emergency path must be commented out so a naive `mysql < file` cannot
  // silently disable the feature; the recommended path is the admin UI
  assert.match(source, /--\s*UPDATE ai_runtime_controls/);
  assert.match(source, /审计|audit/i);
  // operator must see a verification SELECT at the bottom
  assert.match(source, /SELECT[\s\S]*FROM ai_runtime_controls/);
});
