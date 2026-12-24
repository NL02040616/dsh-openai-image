import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { backupPackage, digest, validatePackage } from '../update-package.js';
import { validateRelease } from '../updates.js';

const root = new URL('../', import.meta.url);
const read = name => readFile(new URL(name, root));
const pkg = JSON.parse(await read('package.json'));
const release = JSON.parse(await read('latest.json'));
assert.equal(release.package, pkg.name);
assert.equal(release.version, pkg.version, 'Update latest.json before building the package');
release.dshRange = pkg.peerDependencies['@deepseek-ai/dsh-llm'];
// The feed advertises one range. Every DSH constraint must agree with it.
for (const [name, range] of Object.entries(pkg.peerDependencies)) {
  if (/^@deepseek-ai\/dsh(?:-|$)/.test(name)) assert.equal(range, release.dshRange, name);
}
if (pkg.engines?.dsh !== undefined) assert.equal(pkg.engines.dsh, release.dshRange, 'engines.dsh');
const archive = await backupPackage(fileURLToPath(root));
release.sha256 = digest(archive);
validateRelease(release);
for (const version of release.dshVersions) {
  const files = validatePackage(archive, pkg.version, version, await read('cordis.patch.yml'));
  for (const [name, data] of files) assert.ok(data.equals(await read(name)), name);
}
const name = `${pkg.name}-${pkg.version}.tgz`;
if (process.argv.includes('--check')) {
  assert.equal(digest(await read(name)), release.sha256, 'Stale archive');
  assert.deepEqual(JSON.parse(await read('latest.json')), release, 'Stale release metadata');
} else {
  await writeFile(new URL(name, root), archive);
  await writeFile(new URL('latest.json', root), JSON.stringify(release, null, 2) + '\n');
}
console.log(name, archive.length, release.sha256);
