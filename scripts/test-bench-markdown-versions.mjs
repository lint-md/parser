import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(root, 'scripts', 'bench-markdown-versions.mjs');
const child = spawnSync(process.execPath, [
  script,
  '--baseline', root,
  '--current', root,
  '--runs', '1',
  '--bytes', '1024',
], { encoding: 'utf8' });

assert.equal(child.status, 0, child.stderr);
const result = JSON.parse(child.stdout);
assert.equal(result.runs, 1);
assert.equal(result.bytes, 1024);
for (const version of ['baseline', 'current']) {
  const summary = result.summary[version];
  assert.ok(summary.cjsBytes > 0);
  assert.ok(summary.esmBytes > 0);
  assert.equal(
    summary.totalBundleBytes,
    summary.cjsBundle.totalBundleBytes + summary.esmBundle.totalBundleBytes,
  );
  for (const format of ['cjs', 'esm']) {
    const bundle = summary[`${format}Bundle`];
    assert.ok(bundle.entryBytes > 0);
    assert.ok(bundle.standaloneBytes > bundle.entryBytes);
    assert.equal(bundle.incrementalBytes, bundle.standaloneBytes);
    assert.equal(summary[`${format}Bytes`], bundle.standaloneBytes);
    assert.equal(summary[`${format}GzipBytes`], bundle.standaloneGzipBytes);
    assert.ok(bundle.totalBundleBytes > bundle.standaloneBytes);
    for (const name of ['parseMd', 'parseMdWithSourceMap']) {
      const sample = summary[`${format}/${name}`];
      assert.ok(sample.coldTotalMs > 0);
      assert.ok(sample.rssBytes > 0);
      assert.ok(sample.loadHeapBytes > 0);
    }
  }
}
console.log('Markdown comparison smoke test passed.');

const coldMdxChild = spawnSync(process.execPath, [
  script,
  '--baseline', root,
  '--current', root,
  '--runs', '1',
  '--bytes', '1024',
  '--mode', 'mdx',
  '--baseline-entry', 'mdx',
], { encoding: 'utf8' });

assert.equal(coldMdxChild.status, 0, coldMdxChild.stderr);
const coldMdxResult = JSON.parse(coldMdxChild.stdout);
for (const format of ['cjs', 'esm']) {
  const bundle = coldMdxResult.summary.current[`${format}Bundle`];
  assert.ok(bundle.standaloneBytes > bundle.entryBytes);
  assert.equal(bundle.incrementalBytes, bundle.standaloneBytes);
  assert.equal(coldMdxResult.summary.current[`${format}Bytes`], bundle.standaloneBytes);
}

const mdxChild = spawnSync(process.execPath, [
  script,
  '--baseline', root,
  '--current', root,
  '--runs', '1',
  '--bytes', '1024',
  '--mode', 'mdx',
  '--baseline-entry', 'mdx',
  '--preload-default',
], { encoding: 'utf8' });

assert.equal(mdxChild.status, 0, mdxChild.stderr);
const mdxResult = JSON.parse(mdxChild.stdout);
assert.equal(mdxResult.mode, 'mdx');
assert.equal(mdxResult.preloadDefault, true);
for (const version of ['baseline', 'current']) {
  const summary = mdxResult.summary[version];
  assert.ok(summary.cjsGzipBytes > 0);
  for (const format of ['cjs', 'esm']) {
    const bundle = summary[`${format}Bundle`];
    assert.ok(bundle.standaloneBytes > bundle.incrementalBytes);
    assert.equal(bundle.incrementalBytes, bundle.entryBytes);
    assert.equal(summary[`${format}Bytes`], bundle.incrementalBytes);
    assert.equal(summary[`${format}GzipBytes`], bundle.incrementalGzipBytes);
    for (const name of ['parseMdx', 'parseMdxWithSourceMap']) {
      const sample = summary[`${format}/${name}`];
      assert.ok(sample.coldTotalMs > 0);
      assert.ok(sample.rssBytes > 0);
    }
  }
}
console.log('MDX comparison smoke test passed.');

// Verify backwards compatibility with pre-split baselines that have no shared core file.
const legacyRoot = fs.mkdtempSync(path.join(tmpdir(), 'lint-md-parser-legacy-bench-'));
try {
  const legacyDist = path.join(legacyRoot, 'dist');
  fs.mkdirSync(legacyDist);
  const stubCjs = "const r = () => ({ type: 'root', children: [{}] }); module.exports = { parseMd: r, parseMdWithSourceMap: () => ({ ast: r() }) };\n";
  const stubMjs = "const r = () => ({ type: 'root', children: [{}] }); export const parseMd = r; export const parseMdWithSourceMap = () => ({ ast: r() });\n";
  fs.writeFileSync(path.join(legacyDist, 'lint-md-parser.cjs'), stubCjs);
  fs.writeFileSync(path.join(legacyDist, 'lint-md-parser.mjs'), stubMjs);

  const legacyChild = spawnSync(process.execPath, [
    script,
    '--baseline', legacyRoot,
    '--current', root,
    '--runs', '1',
    '--bytes', '1024',
  ], { encoding: 'utf8' });
  assert.equal(legacyChild.status, 0, legacyChild.stderr);
  const legacyResult = JSON.parse(legacyChild.stdout);
  for (const format of ['cjs', 'esm']) {
    const bundle = legacyResult.summary.baseline[`${format}Bundle`];
    assert.equal(bundle.standaloneBytes, bundle.entryBytes);
    assert.equal(bundle.incrementalBytes, bundle.entryBytes);
    assert.equal(bundle.totalBundleBytes, bundle.entryBytes);
    assert.equal(legacyResult.summary.baseline[`${format}Bytes`], bundle.entryBytes);
  }
}
finally {
  fs.rmSync(legacyRoot, { recursive: true, force: true });
}
console.log('Legacy baseline compatibility test passed.');
