#!/usr/bin/env node
// Compare cold Markdown or MDX calls from two built parser packages.
// Run bench-parse.mjs in each checkout for warm parse and source-map costs.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { gzipSync } from 'node:zlib';

const SCRIPT = fileURLToPath(import.meta.url);
const FIXTURE = '# 标题\n\n这是**粗体**和*斜体*混合的段落文字。\n\n- 列表项 [链接](https://example.com)\n\n';
const MDX_BLOCK = '<Chart label="Keep  value" />\n\n中文 **正文** {x}\n\n';
const FORMATS = [
  { name: 'cjs', file: 'lint-md-parser.cjs' },
  { name: 'esm', file: 'lint-md-parser.mjs' },
];
const MODES = {
  markdown: ['parseMd', 'parseMdWithSourceMap'],
  mdx: ['parseMdx', 'parseMdxWithSourceMap'],
};

function parseArgs() {
  const args = process.argv.slice(2);
  const options = { runs: 7, bytes: 16 * 1024, mode: 'markdown', preloadDefault: false };
  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index];
    if (flag === '--help') {
      console.log('Usage: node scripts/bench-markdown-versions.mjs --baseline <root> --current <root> [--runs <n>] [--bytes <n>] [--mode markdown|mdx] [--preload-default] [--baseline-entry default|mdx]');
      process.exit(0);
    }
    if (flag === '--preload-default') {
      options.preloadDefault = true;
      continue;
    }
    if (!['--baseline', '--current', '--runs', '--bytes', '--mode', '--baseline-entry'].includes(flag))
      throw new Error(`Unknown option: ${flag}`);
    options[flag === '--baseline-entry' ? 'baselineEntry' : flag.slice(2)] = args[++index];
  }
  options.runs = Number(options.runs);
  options.bytes = Number(options.bytes);
  if (!options.baseline || !options.current)
    throw new Error('Both --baseline and --current are required.');
  if (!Number.isSafeInteger(options.runs) || options.runs < 1)
    throw new Error('--runs must be a positive integer.');
  if (!Number.isSafeInteger(options.bytes) || options.bytes < 1)
    throw new Error('--bytes must be a positive integer.');
  if (!(options.mode in MODES))
    throw new Error('--mode must be markdown or mdx.');
  options.baselineEntry ??= 'default';
  if (!['default', 'mdx'].includes(options.baselineEntry))
    throw new Error('--baseline-entry must be default or mdx.');
  return options;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

async function runChild() {
  const {
    BENCH_FILE, BENCH_FORMAT, BENCH_FUNCTION, BENCH_BYTES,
    BENCH_MODE, BENCH_PRELOAD_FILE,
  } = process.env;
  const targetBytes = Number(BENCH_BYTES);
  const input = BENCH_MODE === 'mdx'
    ? 'export const x = 42\n\n' + MDX_BLOCK.repeat(
      Math.max(1, Math.ceil(targetBytes / Buffer.byteLength(MDX_BLOCK))),
    )
    : FIXTURE.repeat(Math.floor(targetBytes / Buffer.byteLength(FIXTURE)))
      + 'a'.repeat(targetBytes % Buffer.byteLength(FIXTURE));
  const load = file => BENCH_FORMAT === 'cjs'
    ? createRequire(import.meta.url)(file)
    : import(pathToFileURL(file).href);
  if (BENCH_PRELOAD_FILE) await load(BENCH_PRELOAD_FILE);
  global.gc?.();
  const before = process.memoryUsage();
  const start = performance.now();
  const parser = await load(BENCH_FILE);
  const loadedAt = performance.now();
  const afterLoad = process.memoryUsage();
  const result = parser[BENCH_FUNCTION](input);
  const parsedAt = performance.now();
  const afterParse = process.memoryUsage();
  const ast = result.ast ?? result;
  if (ast.type !== 'root' || !ast.children?.length)
    throw new Error('The parser returned an empty tree.');
  process.stdout.write(`${JSON.stringify({
    loadMs: loadedAt - start,
    firstParseMs: parsedAt - loadedAt,
    coldTotalMs: parsedAt - start,
    loadHeapBytes: afterLoad.heapUsed - before.heapUsed,
    parseHeapBytes: afterParse.heapUsed - afterLoad.heapUsed,
    rssBytes: afterParse.rss,
    maxRssBytes: process.resourceUsage().maxRSS * 1024,
  })}\n`);
}

function entryFile(root, format, entry) {
  const name = entry === 'mdx'
    ? `lint-md-parser-mdx.${format.name === 'esm' ? 'mjs' : 'cjs'}`
    : format.file;
  return path.resolve(root, 'dist', name);
}

function coreFile(root, format) {
  return path.resolve(
    root,
    'dist',
    `lint-md-parser-core.${format.name === 'esm' ? 'mjs' : 'cjs'}`,
  );
}

function sumFileSizes(files) {
  let bytes = 0;
  let gzipBytes = 0;
  for (const file of new Set(files)) {
    if (!fs.existsSync(file)) continue;
    const content = fs.readFileSync(file);
    bytes += content.length;
    gzipBytes += gzipSync(content).length;
  }
  return { bytes, gzipBytes };
}

function measureFormatBundles(root, format, entry, preloadDefault) {
  const targetFile = entryFile(root, format, entry);
  const defaultFile = entryFile(root, format, 'default');
  const mdxFile = entryFile(root, format, 'mdx');
  const sharedCore = coreFile(root, format);
  const hasCore = fs.existsSync(sharedCore);

  const entrySize = sumFileSizes([targetFile]);
  const standaloneFiles = hasCore ? [targetFile, sharedCore] : [targetFile];
  const standaloneSize = sumFileSizes(standaloneFiles);

  let incrementalFiles;
  if (preloadDefault) {
    // When the default entry was already loaded, any shared core (or the
    // default file itself in pre-split single-entry builds) is already cached.
    incrementalFiles = targetFile === defaultFile ? [] : [targetFile];
  }
  else {
    incrementalFiles = standaloneFiles;
  }
  const incrementalSize = sumFileSizes(incrementalFiles);
  const totalSize = sumFileSizes([defaultFile, mdxFile, sharedCore]);

  return {
    entryBytes: entrySize.bytes,
    entryGzipBytes: entrySize.gzipBytes,
    standaloneBytes: standaloneSize.bytes,
    standaloneGzipBytes: standaloneSize.gzipBytes,
    incrementalBytes: incrementalSize.bytes,
    incrementalGzipBytes: incrementalSize.gzipBytes,
    totalBundleBytes: totalSize.bytes,
    totalBundleGzipBytes: totalSize.gzipBytes,
  };
}

function runSample(root, version, format, functionName, options) {
  const entry = options.mode === 'mdx'
    ? (version === 'baseline' ? options.baselineEntry : 'mdx')
    : 'default';
  const file = entryFile(root, format, entry);
  if (!fs.existsSync(file))
    throw new Error(`Build the package first: ${file}`);
  const child = spawnSync(process.execPath, ['--expose-gc', SCRIPT], {
    env: {
      ...process.env,
      BENCH_MARKDOWN_CHILD: '1',
      BENCH_FILE: file,
      BENCH_PRELOAD_FILE: options.preloadDefault
        ? entryFile(root, format, 'default') : '',
      BENCH_FORMAT: format.name,
      BENCH_FUNCTION: functionName,
      BENCH_BYTES: String(options.bytes),
      BENCH_MODE: options.mode,
    },
    encoding: 'utf8',
  });
  if (child.status !== 0)
    throw new Error(`Sample failed for ${file}: ${child.stderr}`);
  return JSON.parse(child.stdout.trim());
}

function printResults(options) {
  const samples = { baseline: {}, current: {} };
  const functions = MODES[options.mode];
  for (const format of FORMATS) {
    for (const functionName of functions) {
      const key = `${format.name}/${functionName}`;
      samples.baseline[key] = [];
      samples.current[key] = [];
      for (let index = 0; index < options.runs; index += 1) {
        const order = index % 2 ? ['current', 'baseline'] : ['baseline', 'current'];
        for (const version of order)
          samples[version][key].push(runSample(options[version], version, format, functionName, options));
      }
    }
  }
  const summary = {};
  for (const version of ['baseline', 'current']) {
    summary[version] = {};
    let totalBundleBytes = 0;
    let totalBundleGzipBytes = 0;
    for (const format of FORMATS) {
      const entry = options.mode === 'mdx'
        ? (version === 'baseline' ? options.baselineEntry : 'mdx')
        : 'default';
      const bundle = measureFormatBundles(
        options[version],
        format,
        entry,
        options.preloadDefault,
      );
      summary[version][`${format.name}Bundle`] = bundle;
      summary[version][`${format.name}Bytes`] = options.preloadDefault
        ? bundle.incrementalBytes
        : bundle.standaloneBytes;
      summary[version][`${format.name}GzipBytes`] = options.preloadDefault
        ? bundle.incrementalGzipBytes
        : bundle.standaloneGzipBytes;
      totalBundleBytes += bundle.totalBundleBytes;
      totalBundleGzipBytes += bundle.totalBundleGzipBytes;
    }
    summary[version].totalBundleBytes = totalBundleBytes;
    summary[version].totalBundleGzipBytes = totalBundleGzipBytes;
    for (const [key, rows] of Object.entries(samples[version])) {
      summary[version][key] = {};
      for (const field of Object.keys(rows[0]))
        summary[version][key][field] = median(rows.map((row) => row[field]));
    }
  }
  console.log(JSON.stringify({
    node: process.version,
    mode: options.mode,
    preloadDefault: options.preloadDefault,
    bytes: options.bytes,
    runs: options.runs,
    summary,
  }, null, 2));
}

if (process.env.BENCH_MARKDOWN_CHILD === '1')
  await runChild();
else
  printResults(parseArgs());
