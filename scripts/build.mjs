import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const distDir = join(projectRoot, 'dist');
const sharedCorePath = resolve(projectRoot, 'src/shared-core.ts');
const require = createRequire(import.meta.url);

const FORMATS = [
  { format: 'cjs', ext: 'cjs' },
  { format: 'esm', ext: 'mjs' },
];

function externalizeSharedCore(ext) {
  return {
    name: 'externalize-shared-core',
    setup(pluginBuild) {
      pluginBuild.onResolve({ filter: /shared-core(?:\.ts)?$/ }, args => {
        const candidate = args.path.endsWith('.ts')
          ? resolve(args.resolveDir, args.path)
          : resolve(args.resolveDir, `${args.path}.ts`);
        if (candidate === sharedCorePath) {
          return { path: `./lint-md-parser-core.${ext}`, external: true };
        }
        return undefined;
      });
    },
  };
}

async function buildDist() {
  const common = {
    bundle: true,
    platform: 'node',
    minify: true,
  };

  for (const { format, ext } of FORMATS) {
    const plugin = externalizeSharedCore(ext);
    await Promise.all([
      build({
        ...common,
        entryPoints: [sharedCorePath],
        format,
        outfile: join(distDir, `lint-md-parser-core.${ext}`),
      }),
      build({
        ...common,
        entryPoints: [join(projectRoot, 'src/index.ts')],
        format,
        outfile: join(distDir, `lint-md-parser.${ext}`),
        plugins: [plugin],
      }),
      build({
        ...common,
        entryPoints: [join(projectRoot, 'src/mdx.ts')],
        format,
        outfile: join(distDir, `lint-md-parser-mdx.${ext}`),
        plugins: [plugin],
      }),
    ]);
  }
}

function runNodeBin(binPath, args = []) {
  execFileSync(process.execPath, [binPath, ...args], {
    cwd: projectRoot,
    stdio: 'inherit',
  });
}

function buildDeclarations() {
  const tscBin = require.resolve('typescript/bin/tsc');
  const apiExtractorBin = join(
    dirname(require.resolve('@microsoft/api-extractor/package.json')),
    'bin/api-extractor',
  );

  runNodeBin(tscBin);
  runNodeBin(apiExtractorBin, ['run', '--local', '--verbose']);
  runNodeBin(apiExtractorBin, [
    'run',
    '--local',
    '--verbose',
    '--config',
    'api-extractor.mdx.json',
  ]);

  const markdownAugment = readFileSync(
    join(projectRoot, 'scripts/mdast-augment.d.ts'),
    'utf8',
  );
  const mdxAugment = readFileSync(
    join(projectRoot, 'scripts/mdast-mdx-augment.d.ts'),
    'utf8',
  );
  const entryAugments = [
    ['lint-md-parser', markdownAugment],
    ['lint-md-parser-mdx', `${markdownAugment}\n${mdxAugment}`],
  ];
  for (const [base, augment] of entryAugments) {
    const dtsPath = join(distDir, `${base}.d.ts`);
    const content = readFileSync(dtsPath, 'utf8') + augment;
    writeFileSync(dtsPath, content);
    writeFileSync(join(distDir, `${base}.d.cts`), content);
    writeFileSync(join(distDir, `${base}.d.mts`), content);
  }

  rmSync(join(distDir, 'tmp'), { recursive: true, force: true });
}

const args = new Set(process.argv.slice(2));
const onlyDist = args.has('--dist');
const onlyTypes = args.has('--types');

if (!onlyDist && !onlyTypes) {
  rmSync(distDir, { recursive: true, force: true });
  await buildDist();
  buildDeclarations();
}
else {
  if (onlyDist) await buildDist();
  if (onlyTypes) buildDeclarations();
}
