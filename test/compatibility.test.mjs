import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { checkHostServices, matchesDsh, supportsDsh } from '../compatibility.js';
import { backupPackage, pack, unpack, validatePackage } from '../update-package.js';
import { createUpdateChecker, validateRelease } from '../updates.js';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('package.json', root)));
const range = manifest.peerDependencies['@deepseek-ai/dsh-llm'];
const bytes = await backupPackage(fileURLToPath(root));
const files = unpack(bytes);
const patch = files.get('cordis.patch.yml');
const release = { schema: 1, package: manifest.name, version: '1.99.0', publishedAt: '2026-12-24',
  sha256: 'a'.repeat(64), dshVersions: ['0.3.0-rc.5'], dshRange: range, notes: { zh: ['更新'], en: ['Update'] } };

test('plugin, download checks and release feed agree on the supported RC family', async () => {
  for (const [version, expected] of [
    ['0.3.0-rc.3', false], ['0.3.0-rc.4', true], ['0.3.0-rc.5', true], ['0.3.0-rc.6', true],
    ['0.3.0-rc.10', true], ['0.3.0', true], ['0.3.1', false], ['0.3.1-rc.1', false],
    ['0.4.0', false], ['0.2.2-rc.1', false], ['0.3.0-rc.05', false], [null, false],
  ]) {
    assert.equal(supportsDsh(manifest, version), expected, version);
    const validate = () => validatePackage(bytes, manifest.version, version, patch);
    if (expected) assert.ok(validate().has('compatibility.js'));
    else assert.throws(validate, /incompatible-package/);
    const result = await createUpdateChecker({ currentVersion: manifest.version, dshVersion: version,
      fetchImpl: async () => Response.json(release) }).check();
    assert.equal(result.compatibility, !version ? 'unknown' : expected ? 'compatible' : 'incompatible');
  }
});

test('pinned archives stay pinned and malformed or conflicting compatibility declarations fail closed', async () => {
  const old = await readFile(new URL('dsh-openai-image-1.9.0.tgz', root));
  validatePackage(old, '1.9.0', '0.3.0-rc.4', patch);
  assert.throws(() => validatePackage(old, '1.9.0', '0.3.0-rc.5', patch), /incompatible-package/);
  for (const dshRange of ['*', '>=0.3.0-rc.4 <=0.4.0', '>=0.3.0-rc.6 <=0.3.0', 42, null]) {
    assert.throws(() => validateRelease({ ...release, dshRange }));
  }
  for (const extra of [{ engines: { dsh: '0.3.0-rc.4' } },
    { peerDependencies: { ...manifest.peerDependencies, '@deepseek-ai/dsh-tools': '0.3.0-rc.4' } },
    { peerDependencies: { ...manifest.peerDependencies, '@deepseek-ai/dsh-llm': undefined } }]) {
    const wrong = new Map(files);
    wrong.set('package.json', Buffer.from(JSON.stringify({ ...manifest, ...extra })));
    assert.throws(() => validatePackage(pack(wrong), manifest.version, '0.3.0-rc.5', patch), /incompatible-package/);
  }
  assert.equal(matchesDsh('0.3.0-rc.4', '0.3.0-rc.5'), false);
});

test('startup identifies a missing image service without invoking it', () => {
  const never = () => assert.fail('no service calls during compatibility checks');
  const ctx = { llm: { registerAdapter: never }, credentials: { resolve: never },
    attachments: { saveImage: never, readImage: never }, tools: { register: never } };
  checkHostServices(ctx);
  delete ctx.attachments.saveImage;
  assert.throws(() => checkHostServices(ctx), /attachments\.saveImage/);
});
