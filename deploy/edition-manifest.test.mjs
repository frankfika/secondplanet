import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const manifest = JSON.parse(readFileSync(new URL('../edition-manifest.json', import.meta.url), 'utf8'));
const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('Enterprise edition manifest matches the repository release identity', () => {
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.product, 'SecondPlanet');
  assert.equal(manifest.edition, 'enterprise');
  assert.equal(manifest.releaseVersion, packageJson.version);
  assert.equal(
    manifest.communityRepository,
    'https://github.com/frankfika/secondplanet-community',
  );
});

test('an active compatibility claim pins an immutable Community version and commit', () => {
  if (manifest.compatibilityStatus === 'extraction_pending') {
    assert.equal(manifest.communityCoreVersion, null);
    assert.equal(manifest.communityCommit, null);
    return;
  }

  assert.match(manifest.communityCoreVersion, /^\d+\.\d+\.\d+$/);
  assert.match(manifest.communityCommit, /^[0-9a-f]{40}$/);
});

