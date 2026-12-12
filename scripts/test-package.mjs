import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const testRoot = mkdtempSync(join(tmpdir(), 'lint-md-parser-package-'));
const tarball = join(testRoot, 'lint-md-parser.tgz');
const consumerRoot = join(testRoot, 'consumer');

const run = (command, args, cwd = consumerRoot) =>
  execFileSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trim();

try {
  run('pnpm', ['pack', '--out', tarball], projectRoot);

  mkdirSync(consumerRoot);
  writeFileSync(
    join(consumerRoot, 'package.json'),
    JSON.stringify({ name: 'package-smoke-test', private: true }, null, 2),
  );

  run('pnpm', ['add', tarball]);

  const installedManifest = JSON.parse(
    readFileSync(
      join(consumerRoot, 'node_modules/@lint-md/parser/package.json'),
      'utf8',
    ),
  );
  assert.deepEqual(
    Object.keys(installedManifest.dependencies).sort(),
    ['@types/estree-jsx', '@types/mdast'],
  );
  assert.equal(installedManifest.license, 'MIT');
  assert.equal(installedManifest.homepage, 'https://github.com/lint-md/parser#readme');
  assert.deepEqual(installedManifest.repository, {
    type: 'git',
    url: 'git+https://github.com/lint-md/parser.git',
  });
  assert.deepEqual(installedManifest.bugs, {
    url: 'https://github.com/lint-md/parser/issues',
  });
  assert.deepEqual(installedManifest.keywords, [
    'markdown', 'parser', 'remark', 'mdast', 'mdx', 'lint-md',
  ]);
  assert.deepEqual(installedManifest.publishConfig, { access: 'public' });
  assert.match(
    readFileSync(join(consumerRoot, 'node_modules/@lint-md/parser/LICENSE'), 'utf8'),
    /^MIT License\r?\n\r?\nCopyright \(c\) 2021 hustcc/,
  );

  const cjsResult = run('node', [
    '-e',
    "const parser = require('@lint-md/parser'); process.stdout.write(parser.parseMd('# CJS').type)",
  ]);
  assert.equal(cjsResult, 'root');

  const defaultMdxResult = run('node', [
    '-e',
    "const parser = require('@lint-md/parser'); process.stdout.write(String(parser.parseMdx))",
  ]);
  assert.equal(defaultMdxResult, 'undefined');

  const cjsStringifyResult = run('node', [
    '-e',
    "const parser = require('@lint-md/parser'); process.stdout.write(String(parser.stringifyMdAst === parser.revertMdAstNode))",
  ]);
  assert.equal(cjsStringifyResult, 'true');

  const esmResult = run('node', [
    '--input-type=module',
    '-e',
    "import { parseMd } from '@lint-md/parser'; process.stdout.write(parseMd('# ESM').type)",
  ]);
  assert.equal(esmResult, 'root');

  const mdxResult = run('node', [
    '--input-type=module',
    '-e',
    "import { parseMdx, parseMdxWithSourceMap } from '@lint-md/parser/mdx'; const input = '<Card title=\"A  B\" />'; process.stdout.write([parseMdx(input).children[0].type, parseMdxWithSourceMap(input).ast.children[0].type].join(','))",
  ]);
  assert.equal(mdxResult, 'mdxJsxFlowElement,mdxJsxFlowElement');

  const cjsMdxResult = run('node', [
    '-e',
    "const md = require('@lint-md/parser'); const parser = require('@lint-md/parser/mdx'); const input = '<Card title=\"Keep\" />'; const doc = parser.parseMdxWithSourceMap(input); let code = ''; let shared = false; try { doc.sourceMap.getRaw(doc.ast.children[0].attributes[0]); } catch (error) { code = error.code; shared = error instanceof md.SourceMapUnavailableError; } process.stdout.write([parser.parseMdx(input).children[0].type, code, shared].join(','))",
  ]);
  assert.equal(cjsMdxResult, 'mdxJsxFlowElement,ERR_SOURCE_MAP_UNAVAILABLE,true');

  const esmSharedErrorResult = run('node', [
    '--input-type=module',
    '-e',
    "import { SourceMapUnavailableError } from '@lint-md/parser'; import { parseMdxWithSourceMap } from '@lint-md/parser/mdx'; const doc = parseMdxWithSourceMap('<Card title=\"Keep\" />'); let shared = false; try { doc.sourceMap.getRaw(doc.ast.children[0].attributes[0]); } catch (error) { shared = error instanceof SourceMapUnavailableError; } process.stdout.write(String(shared))",
  ]);
  assert.equal(esmSharedErrorResult, 'true');

  const esmStringifyResult = run('node', [
    '--input-type=module',
    '-e',
    "import { stringifyMdAst, revertMdAstNode } from '@lint-md/parser'; process.stdout.write(String(stringifyMdAst === revertMdAstNode))",
  ]);
  assert.equal(esmStringifyResult, 'true');

  // parseMdWithSourceMap + the three public error classes must be present in
  // the installed tarball, for both CJS and ESM entry points.
  const cjsSourceMapResult = run('node', [
    '-e',
    "const parser = require('@lint-md/parser'); const doc = parser.parseMdWithSourceMap('# CJS'); process.stdout.write([doc.ast.type, typeof parser.SourceMapError, typeof parser.SourceMapConsistencyError, typeof parser.SourceMapUnavailableError, new parser.SourceMapConsistencyError().name, new parser.SourceMapConsistencyError().code].join(','))",
  ]);
  assert.equal(
    cjsSourceMapResult,
    'root,function,function,function,SourceMapConsistencyError,ERR_SOURCE_MAP_CONSISTENCY',
  );

  const esmSourceMapResult = run('node', [
    '--input-type=module',
    '-e',
    "import { parseMdWithSourceMap, SourceMapError, SourceMapConsistencyError, SourceMapUnavailableError } from '@lint-md/parser'; const doc = parseMdWithSourceMap('# ESM'); process.stdout.write([doc.ast.type, typeof SourceMapError, typeof SourceMapConsistencyError, typeof SourceMapUnavailableError, new SourceMapUnavailableError().name, new SourceMapUnavailableError().code].join(','))",
  ]);
  assert.equal(
    esmSourceMapResult,
    'root,function,function,function,SourceMapUnavailableError,ERR_SOURCE_MAP_UNAVAILABLE',
  );

  writeFileSync(
    join(consumerRoot, 'consumer.mts'),
    [
      "import type {",
      '  MarkdownContainerDirective,',
      '  MarkdownInlineMath,',
      '  MarkdownLeafDirective,',
      '  MarkdownMath,',
      '  MarkdownRoot,',
      '  MarkdownTextDirective,',
      "} from '@lint-md/parser';",
      "import { parseMd, revertMdAstNode, stringifyMdAst } from '@lint-md/parser';",
      "import { parseMdx, parseMdxWithSourceMap } from '@lint-md/parser/mdx';",
      '',
      'const markdown: string = revertMdAstNode(parseMd("# ESM"));',
      'const same: boolean = stringifyMdAst === revertMdAstNode;',
      'void markdown;',
      'void same;',
      '',
      'function assertType<T>(_val: T): void {}',
      '',
      'const root = parseMd("# test");',
      'const mdxDoc = parseMdxWithSourceMap(',
      '  "export const name = \\"MDX\\"\\n\\n<Card title=\\"A  B\\" />\\n\\n[Hello {name}](https://example.com)\\n\\n{1 + 2}",',
      ');',
      'const mdxRoot = parseMdx("<Card title=\\"A  B\\" />");',
      'assertType<string>(mdxDoc.sourceMap.getRaw(mdxDoc.ast));',
      'for (const child of mdxDoc.ast.children) {',
      '  if (child.type === "mdxjsEsm") {',
      '    assertType<string>(child.value);',
      '    assertType<string>(mdxDoc.sourceMap.getRaw(child));',
      '    void child.data?.estree?.body;',
      '  }',
      '  if (child.type === "mdxJsxFlowElement") {',
      '    assertType<string>(mdxDoc.sourceMap.getRaw(child));',
      '  }',
      '  if (child.type === "mdxFlowExpression") {',
      '    assertType<string>(mdxDoc.sourceMap.getRaw(child));',
      '  }',
      '  if (child.type === "paragraph") {',
      '    for (const inline of child.children) {',
      '      if (inline.type === "mdxTextExpression") {',
      '        assertType<string>(mdxDoc.sourceMap.getRaw(inline));',
      '      }',
      '      if (inline.type === "link") {',
      '        assertType<number>(',
      '          mdxDoc.sourceMap.getFieldSourceRange(inline, "url", 0, inline.url.length).start.offset,',
      '        );',
      '      }',
      '    }',
      '  }',
      '}',
      'void mdxRoot;',
      'for (const child of root.children) {',
      '  // @ts-expect-error parseMd() stays isolated even when /mdx is also imported.',
      '  if (child.type === "mdxjsEsm") {',
      '    void child;',
      '  }',
      '}',
      '',
      'for (const child of root.children) {',
      '  if (child.type === "yaml") {',
      '    assertType<string>(child.value);',
      '  }',
      '',
      '  if (child.type === "table") {',
      '    for (const row of child.children) {',
      '      assertType<string>(row.type);',
      '    }',
      '  }',
      '',
      '  if (child.type === "delete") {',
      '    assertType<string>(child.children[0]!.type);',
      '  }',
      '',
      '  if (child.type === "footnoteDefinition") {',
      '    assertType<string>(child.identifier);',
      '  }',
      '',
      '  if (child.type === "math") {',
      '    assertType<MarkdownMath>(child);',
      '    assertType<string>(child.value);',
      '    if (child.meta) assertType<string>(child.meta);',
      '  }',
      '',
      '  if (child.type === "containerDirective") {',
      '    assertType<MarkdownContainerDirective>(child);',
      '    assertType<string>(child.name);',
      '    if (child.attributes) assertType<Record<string, string | null | undefined>>(child.attributes);',
      '    for (const item of child.children) {',
      '      assertType<string>(item.type);',
      '    }',
      '  }',
      '',
      '  if (child.type === "leafDirective") {',
      '    assertType<MarkdownLeafDirective>(child);',
      '    assertType<string>(child.name);',
      '    for (const item of child.children) {',
      '      assertType<string>(item.type);',
      '    }',
      '  }',
      '',
      '  if (child.type === "paragraph") {',
      '    for (const pc of child.children) {',
      '      if (pc.type === "inlineMath") {',
      '        assertType<MarkdownInlineMath>(pc);',
      '        assertType<string>(pc.value);',
      '      }',
      '',
      '      if (pc.type === "textDirective") {',
      '        assertType<MarkdownTextDirective>(pc);',
      '        assertType<string>(pc.name);',
      '        for (const item of pc.children) {',
      '          assertType<string>(item.type);',
      '        }',
      '      }',
      '    }',
      '  }',
      '}',
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(consumerRoot, 'consumer.cts'),
    [
      "import type {",
      '  MarkdownContainerDirective,',
      '  MarkdownInlineMath,',
      '  MarkdownLeafDirective,',
      '  MarkdownMath,',
      '  MarkdownRoot,',
      '  MarkdownTextDirective,',
      "} from '@lint-md/parser';",
      "import parser = require('@lint-md/parser');",
      "import mdx = require('@lint-md/parser/mdx');",
      '',
      'const markdown: string = parser.revertMdAstNode(parser.parseMd("# CJS"));',
      'const same: boolean = parser.stringifyMdAst === parser.revertMdAstNode;',
      'void markdown;',
      'void same;',
      '',
      'function assertType<T>(_val: T): void {}',
      '',
      'const root = parser.parseMd("# test");',
      'const mdxRoot = mdx.parseMdx("<Card />");',
      'void mdxRoot;',
      '',
      'for (const child of root.children) {',
      '  if (child.type === "yaml") {',
      '    assertType<string>(child.value);',
      '  }',
      '',
      '  if (child.type === "table") {',
      '    for (const row of child.children) {',
      '      assertType<string>(row.type);',
      '    }',
      '  }',
      '',
      '  if (child.type === "delete") {',
      '    assertType<string>(child.children[0]!.type);',
      '  }',
      '',
      '  if (child.type === "footnoteDefinition") {',
      '    assertType<string>(child.identifier);',
      '  }',
      '',
      '  if (child.type === "math") {',
      '    assertType<MarkdownMath>(child);',
      '    assertType<string>(child.value);',
      '    if (child.meta) assertType<string>(child.meta);',
      '  }',
      '',
      '  if (child.type === "containerDirective") {',
      '    assertType<MarkdownContainerDirective>(child);',
      '    assertType<string>(child.name);',
      '    if (child.attributes) assertType<Record<string, string | null | undefined>>(child.attributes);',
      '    for (const item of child.children) {',
      '      assertType<string>(item.type);',
      '    }',
      '  }',
      '',
      '  if (child.type === "leafDirective") {',
      '    assertType<MarkdownLeafDirective>(child);',
      '    assertType<string>(child.name);',
      '    for (const item of child.children) {',
      '      assertType<string>(item.type);',
      '    }',
      '  }',
      '',
      '  if (child.type === "paragraph") {',
      '    for (const pc of child.children) {',
      '      if (pc.type === "inlineMath") {',
      '        assertType<MarkdownInlineMath>(pc);',
      '        assertType<string>(pc.value);',
      '      }',
      '',
      '      if (pc.type === "textDirective") {',
      '        assertType<MarkdownTextDirective>(pc);',
      '        assertType<string>(pc.name);',
      '        for (const item of pc.children) {',
      '          assertType<string>(item.type);',
      '        }',
      '      }',
      '    }',
      '  }',
      '}',
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(consumerRoot, 'tsconfig.json'),
    JSON.stringify(
      {
        compilerOptions: {
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          noEmit: true,
          skipLibCheck: false,
          strict: true,
          target: 'ES2020',
        },
        include: ['./consumer.cts', './consumer.mts'],
      },
      null,
      2,
    ),
  );

  run(join(projectRoot, 'node_modules/.bin/tsc'), ['-p', 'tsconfig.json']);

  // Verify that importing only the default entry does not pull MDX node types
  // or MDX mdast augmentations into pure Markdown consumers.
  writeFileSync(
    join(consumerRoot, 'markdown-only.mts'),
    [
      "import { parseMd } from '@lint-md/parser';",
      '// @ts-expect-error MDX types are isolated to @lint-md/parser/mdx.',
      "import type { MdxjsEsm } from '@lint-md/parser';",
      '',
      'const root = parseMd("# Markdown only");',
      'for (const child of root.children) {',
      '  // @ts-expect-error Default entry must not augment mdast with MDX nodes.',
      '  if (child.type === "mdxjsEsm") {',
      '    void child;',
      '  }',
      '}',
      'type Unused = MdxjsEsm;',
      'void (0 as unknown as Unused);',
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(consumerRoot, 'tsconfig.markdown-only.json'),
    JSON.stringify(
      {
        compilerOptions: {
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          noEmit: true,
          skipLibCheck: false,
          strict: true,
          target: 'ES2020',
        },
        include: ['./markdown-only.mts'],
      },
      null,
      2,
    ),
  );
  run(join(projectRoot, 'node_modules/.bin/tsc'), ['-p', 'tsconfig.markdown-only.json']);

  // Verify real coexistence with upstream mdast-util-mdx@2.0.1 under
  // skipLibCheck: false (no TS2717 declaration-merging conflicts and no TS2322
  // assignability regressions for estree / MDX node types).
  run('pnpm', ['add', '--save-dev', 'mdast-util-mdx@2.0.1']);
  writeFileSync(
    join(consumerRoot, 'coexist.mts'),
    [
      "import { parseMdx, parseMdxWithSourceMap } from '@lint-md/parser/mdx';",
      'import type {',
      '  MdxFlowExpression as ParserMdxFlowExpression,',
      '  MdxjsEsm as ParserMdxjsEsm,',
      '  MdxJsxAttribute as ParserMdxJsxAttribute,',
      '  MdxJsxAttributeValueExpression as ParserMdxJsxAttributeValueExpression,',
      '  MdxJsxExpressionAttribute as ParserMdxJsxExpressionAttribute,',
      '  MdxJsxFlowElement as ParserMdxJsxFlowElement,',
      '  MdxJsxTextElement as ParserMdxJsxTextElement,',
      '  MdxTextExpression as ParserMdxTextExpression,',
      "} from '@lint-md/parser/mdx';",
      'import type {',
      '  MdxFlowExpression as UpstreamMdxFlowExpression,',
      '  MdxjsEsm as UpstreamMdxjsEsm,',
      '  MdxJsxAttribute as UpstreamMdxJsxAttribute,',
      '  MdxJsxAttributeValueExpression as UpstreamMdxJsxAttributeValueExpression,',
      '  MdxJsxExpressionAttribute as UpstreamMdxJsxExpressionAttribute,',
      '  MdxJsxFlowElement as UpstreamMdxJsxFlowElement,',
      '  MdxJsxTextElement as UpstreamMdxJsxTextElement,',
      '  MdxTextExpression as UpstreamMdxTextExpression,',
      "} from 'mdast-util-mdx';",
      '',
      'const root = parseMdx("export const x = 1\\n\\n<Card a={x} {...p}>hi {x}</Card>\\n\\n{x}");',
      'for (const child of root.children) {',
      '  if (child.type === "mdxjsEsm") {',
      '    const p: ParserMdxjsEsm = child;',
      '    const u: UpstreamMdxjsEsm = p;',
      '    void u.data?.estree?.body;',
      '  }',
      '  if (child.type === "mdxFlowExpression") {',
      '    const p: ParserMdxFlowExpression = child;',
      '    const u: UpstreamMdxFlowExpression = p;',
      '    void u.data?.estree?.body;',
      '  }',
      '  if (child.type === "mdxJsxFlowElement") {',
      '    const p: ParserMdxJsxFlowElement = child;',
      '    const u: UpstreamMdxJsxFlowElement = p;',
      '    for (const attr of p.attributes) {',
      '      if (attr.type === "mdxJsxAttribute") {',
      '        const pa: ParserMdxJsxAttribute = attr;',
      '        const ua: UpstreamMdxJsxAttribute = pa;',
      '        if (pa.value && typeof pa.value === "object") {',
      '          const pv: ParserMdxJsxAttributeValueExpression = pa.value;',
      '          const uv: UpstreamMdxJsxAttributeValueExpression = pv;',
      '          void uv.data?.estree?.body;',
      '        }',
      '        void ua;',
      '      }',
      '      else {',
      '        const pe: ParserMdxJsxExpressionAttribute = attr;',
      '        const ue: UpstreamMdxJsxExpressionAttribute = pe;',
      '        void ue.data?.estree?.body;',
      '      }',
      '    }',
      '    void u;',
      '  }',
      '  if (child.type === "paragraph") {',
      '    for (const inline of child.children) {',
      '      if (inline.type === "mdxTextExpression") {',
      '        const p: ParserMdxTextExpression = inline;',
      '        const u: UpstreamMdxTextExpression = p;',
      '        void u.data?.estree?.body;',
      '      }',
      '      if (inline.type === "mdxJsxTextElement") {',
      '        const p: ParserMdxJsxTextElement = inline;',
      '        const u: UpstreamMdxJsxTextElement = p;',
      '        void u;',
      '      }',
      '    }',
      '  }',
      '}',
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(consumerRoot, 'tsconfig.coexist.json'),
    JSON.stringify(
      {
        compilerOptions: {
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          noEmit: true,
          skipLibCheck: false,
          strict: true,
          target: 'ES2020',
        },
        include: ['./coexist.mts'],
      },
      null,
      2,
    ),
  );
  run(join(projectRoot, 'node_modules/.bin/tsc'), ['-p', 'tsconfig.coexist.json']);
} finally {
  rmSync(testRoot, { force: true, recursive: true });
}
