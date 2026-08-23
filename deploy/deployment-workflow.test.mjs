import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);

test('production backup cannot consume the remaining SSH deployment script', async () => {
  const workflow = await readFile(
    new URL('.github/workflows/deploy-production.yml', root),
    'utf8',
  );

  assert.match(
    workflow,
    /backup-production\.sh" "\$env_file" "\$backup_root" <\/dev\/null/,
  );
});
