# Changelog

## 0.6.0

### Changed

- MDX 节点类型仅从 `@lint-md/parser/mdx` 导出。默认入口不再导出这些类型。
- MDX 类型不再全局扩展 `mdast`。`PositionedMdxRoot` 包含 MDX 子节点类型。
- 默认入口和 MDX 入口共用 Markdown 核心产物，减少重复打包。
- 启用 TypeScript 严格模式。升级 ESLint，并改用 flat config。

### Fixed

- 遇到无法逐字映射的虚拟 Tab 空格时，源码映射会拒绝返回错误范围。
- MDX 节点可传入 `sourceMap.getRaw()` 和 `getFieldSourceRange()`。

### Tests

- 增加 CommonMark 规范一致性检查、源码覆盖率阈值和 Tab 映射回归测试。

## 0.5.1

### Fixed

- 修复 GFM 表格中的转义管道符导致两个解析入口返回不同 `inlineCode.value` 的问题（#161）。
- 修复 Unicode 符号导致 emphasis 解析偏离 CommonMark 0.31.2 的问题（#162）。

### Changed

- 补全 npm 包元数据和 MIT 许可证（#154）。

### Tests

- 新增 Markdown 和 MDX Corpus 回归测试（#157）。
- 新增 CommonMark 0.31.2 规范测试（#160）。

## 0.5.0

### Added

- 新增 `@lint-md/parser/mdx` 入口，提供 `parseMdx()`、`parseMdxWithSourceMap()` 和 MDX 节点类型（#145、#149）。
- 保留 MDX JSX 与表达式节点，并为其中的 Markdown 文本提供源码映射（#145）。

### Changed

- 默认入口仅加载 Markdown 解析器。MDX 用户需改用 `@lint-md/parser/mdx`（#149）。
- 分别构建两个入口的 CJS、ESM 和类型声明（#149）。

### Tests

- 覆盖 MDX 源码映射边界、语法保留和编辑后的原始字节（#146）。
- 新增普通 Markdown 解析性能对比和回归检查（#148）。

## 0.4.0

### Added

- 新增 `MarkdownSourceMap.getCodeSourceInfo()`。它返回 block `code` 节点的源码结构：fenced（含 `openingFence` 与 `infoInsertPoint`）或 indented。parser 在解析阶段记录该结构，consumer 不再重新扫描 Markdown（#141）。

## 0.3.2

### Refactored

- 在 parser handler 中记录 `inlineCode`、fenced code 和 indented code 的源码映射（#135、#136、#137）。
- 在 parser handler 中记录 link 与 definition URL destination 的源码映射（#138）。
- 删除 AST 生成后的 code 与 URL 二次解析逻辑，保持公开 API 和 source-map 契约不变（#135、#136、#137、#138）。

## 0.3.1

### Changed

- 将本地和 CI 使用的 pnpm 版本升级到 11.27.1（#129）。

### Perf

- 回移 `micromark-util-subtokenize` v2 的 splice buffer，避免密集软换行解析的平方级增长（#131）。

### Tests

- 新增解析阶段 benchmark 和软换行密度场景（#126、#128）。
- 将密集软换行的增长上限收紧到 6 倍（#131）。

## 0.3.0

### Added

- 新增 `MarkdownSourceMap.getValueSourceIndex()`。其 `sourceOffsetAt()` 方法将 value 边界映射为原始 Markdown offset。顺序查询使用游标，反向查询使用二分查找（#121）。

### Changed

- 在包元数据中声明 `sideEffects: false`，便于下游打包器删除未使用代码（#114）。

### Perf

- 避免 indented code 源码映射的平方级 suffix 搜索（#118）。
- 简化 `getSourceRange()` 的热路径，减少重复查询和临时分配（#120）。
- `getValueSourceIndex()` 为顺序查询保留游标，为反向查询使用二分查找（#122）。

## 0.2.2

### Changed

- source-map validation 工作流（打包 parser 产物并安装到 lint-md/core 跑全量测试）新增 `pull_request` 触发，限定高风险路径（`src/**`、`etc/**`、`package.json`、`scripts/test-package.mjs`）；docs-only 等 PR 不再运行该验证。保留每周 cron 与手动触发作为安全网，覆盖 core 自身依赖变动造成的破坏（#105）

### Perf

- `getSourceRange()` range query 复用已解析的 segment index，每次 range query 从 4 次二分查找降为 2 次（#108）
- `parseMdWithSourceMap()` 延迟构建 `lineStarts`，`getRaw()`-only 调用方不再触发 Markdown 全文扫描和 `number[]` 分配（#109）
- `getSourceRange()` 延迟构建 `sourceGapPrefix`，仅在多 segment range query 时构建并缓存（#110）
- 消除 inline code、code segment 和 URL mapping 验证过程中的临时字符串和数组重建：`[...interior]` spread → `charCodeAt` 循环，`sourceValue` 拼接 → `equalRange` 逐字符比较，`value` 拼接 → `startsWith` 增量验证（#111）

### Tests

- 将 52 KB 的 `__tests__/source-map.spec.ts`（1273 行、150 用例）拆分为 `__tests__/source-map/` 下按功能域组织的 9 个 spec：supported-fields、text、inline-code、code、url、range-contract、ownership、errors、ast-parity。describe 标题逐字保留，测试体逐字搬运（仅调整 import 路径）；用例总数与断言不变，零运行时行为变更、零公开 API 变更。原有的 differential / invariants / edge-cases / fixer-integration 四个 spec 不受影响（#106）

## 0.2.1

### Refactored

- 拆分 source-map 的 recording extension 与 code segment reconstruction，缩小 `build-source-map.ts` 的职责范围。
- 保持公开 API、解析行为、source-map 契约和 CJS / ESM 产物不变。

### Tests

- 保留 source-map、AST parity、CJS / ESM 和打包安装验证。

## 0.2.0

### Added

- 新增 `MarkdownSourceMap.getFieldSourceRange(node, 'url', ...)`，为 `link.url` 与 `definition.url` 提供字段型源码映射，覆盖 `<…>` wrapper、转义与实体（#68）
- `MarkdownSourceMap.getSourceRange()` 新增对 fenced 与 indented `code.value` 的源码映射支持，覆盖围栏、info/meta、blockquote/list 容器前缀、缩进剥离、空行以及 CR、LF、CRLF（#67）
- `MarkdownSourceMap.getSourceRange()` 新增对 `inlineCode.value` 的源码映射支持，覆盖多反引号定界符、首尾 padding 规则以及 CR、LF、CRLF；同时新增公开类型 `MarkdownInlineCodeNode`（#66）

### Fixed

- 修复 `getSourceRange()` 在 blockquote marker、list indentation 等容器语法分隔同一 value 的源码片段时，错误返回包含容器语法的连续范围；现在此类无法由单个 `ParsedPosition` 准确表示的范围会抛出 `RangeError`（#80）。
- 修复 fenced 与 indented `code.value` 在 blockquote/list 容器前缀中包含 Tab 时无法建立源码映射的问题；无法逐字面还原 Tab 展开的虚拟空格时仍安全地拒绝映射（#76）。
- 修复没有 closing fence 的空 fenced code block 将 opening fence 误判为 closing fence，导致 `getSourceRange(code, 0, 0)` 返回 opening 位置而非 EOF 的问题（#75）。
- 修复转义字符后紧跟 CRLF 时，换行 source-map segment 错误继承 `escape` kind，导致 `\r` 与 `\n` 被作为同一原子段映射（两者映射到整个 `\r\n` 且重叠、CR/LF 之间的空区间误抛 `RangeError`）的问题；换行现按逐 UTF-16 code unit 正确映射（#57）

### Changed

- `MarkdownSourceMapSegment` 与 `SourceMapSegmentKind` 改为 source-map 内部实现细节，不再从 `@lint-md/parser` 导出；公开 API 仅保留可由 `MarkdownSourceMap` 实际使用的类型，且移除从未产生的 `generated` segment kind（#60）

### Tests

- `scripts/bench-source-map.mjs` 新增 URL 字段映射构建 benchmark：报告 16/32/64/128/256/512 KiB 的连续非实体 `&` destination，并在 Node 22 CI smoke 中以 128→512 KiB 中位耗时增长比率阻止平方级回归（#74）。
- 新增确定性差分组合 fuzz 测试（`__tests__/source-map/differential.spec.ts`）：枚举原子 Markdown 片段的笛卡尔积（225 个 pair、1125 个 triple、300 个行首前缀组合，以及 13 个 CRLF+x oracle，共 1663 个生成用例）。每篇文档断言 AST parity、整值 range 与逐 UTF-16 code unit range 均单调且落在原文内、`getRaw` 与整值区间一致；并新增「任意前序构造后接 CRLF+x」的 oracle 检查——从生成输入的已知后缀位置直接断言 `\r`/`\n`/x 各自映射为单个源码 code unit（oracle 来自输入而非映射结果，避免用被测输出反推 literal），系统覆盖 #57「前序构造污染后续 literal」类别。通用 fuzz 不再 swallow `getRaw` 异常，且对每个 owned node（含非 text）断言 `getRaw` 等于其 position 的源码切片。该测试纳入默认 Jest suite，并随现有 CI 测试任务执行（#58）。


## 0.1.3

### Added

- 新增 `parseMdWithSourceMap(md)`，在解析同时产出 `text` 节点 `value` 到原始 Markdown 的源码映射（`MarkdownSourceMap`）
- 新增公开类型 `ParsedMarkdownDocument`、`MarkdownSourceMap`、`MarkdownSourceMapSegment`、`SourceMapSegmentKind`
- `MarkdownSourceMap.getRaw` / `getSourceRange` 提供"归一化 value → 原始 source 区间"的反查能力，autolink 内保持字面量的 `&amp;` 也正确映射
- 新增依赖：`mdast-util-from-markdown`、`decode-named-character-reference`、`micromark-util-decode-numeric-character-reference`（与 remark 内部使用的版本一致，避免实体解码语义漂移）
- 新增公开错误类型 `SourceMapError` / `SourceMapConsistencyError` / `SourceMapUnavailableError`：继承 `RangeError` 并带稳定 `code` 字段（`ERR_SOURCE_MAP_CONSISTENCY` / `ERR_SOURCE_MAP_UNAVAILABLE`，类型为字面量联合 `SourceMapErrorCode`），区分「映射失效」「无可用映射」「非法参数」三条错误路径，`instanceof` 不可靠时可用 `code` 判断
- `getRaw` / `getSourceRange` 检测解析后被修改的 text 节点并抛 `SourceMapConsistencyError`（映射仅对原始解析值有效；赋入相同内容的 `value` 不受影响）

### Tests

- 新增 `__tests__/source-map.spec.ts`，覆盖转义、命名 / 十进制 / 十六进制字符引用、双 UTF-16 code unit 解码、autolink 字面量、`&#0;` / `&#128;` / `&#xFDD0;` 等非法码点、CRLF 与多行、连续片段、插件拆分（www / email autolink 前后的兄弟 text 节点）与无法归因节点的 `RangeError` 契约，以及 `getRaw` / `getSourceRange` 的越界与外来节点契约
- 新增 error lifecycle 测试：解析后修改 text 节点抛 `SourceMapConsistencyError`（含 `code` / `name` / `instanceof` 断言）、解析后加入 AST 的 text 节点（即使带看似合法的 position）抛 `SourceMapUnavailableError`、无映射节点抛 `SourceMapUnavailableError`、非法参数保持普通 `RangeError`、多次解析的 source map 相互隔离
- CJS / ESM 运行时冒烟测试覆盖 `parseMdWithSourceMap` 与错误类导出（含预期输出断言）；tarball 冒烟测试从安装后的包分别验证 CJS / ESM 的 `parseMdWithSourceMap` 与三个错误类的名称与 `code`

### Fixed

- `getSourceRange` 将转义 / 字符引用 / 非法码点归一化视为**不可拆分原子**：任何与其相交的 value range 都返回该 segment 的完整 source range，避免自动修复只替换实体的一半；仅 `literal` 段支持逐 code unit 边界
- `pointAtOffset` 改为复用与 micromark 一致的换行与列约定（CRLF / CR / LF 均结束一行，列按 UTF-16 code unit 计数），修复 `a\rb`、astral Unicode 等场景的 `line` / `column` 错误
- `getRaw(node)` 改用节点自身的 `position` 从原文切片，对任意带 position 的 AST 节点（root、paragraph 等）都有效，不再仅限被记录的 text 节点
- 非法码点（如 `&#0;` / `&#128;` / `&#xFDD0;`）正确记录为 `normalization` kind，而非 `character-reference`

### Changed

- `getSourceRange` 的结束位置改由 `valueEnd - 1` 所在 segment 计算，避免 `[0,1)` 误吞紧随其后的实体 / 转义（如 `A&amp;B` 仅映射 `A`）；空区间 `[i,i)` 若落在原子段内部则抛出 `RangeError`，因为那里不存在准确的原文边界
- `getRaw(textNode)` 改为使用已记录的 source-map segment 的**完整** outer-token 区间（如 `&#0;` 现在返回完整的 `&#0;`，含结尾分号）；非 text 节点仍使用节点自身 `position`

### Refactored

- 解析器不再在模块初始化时改写共享的第三方扩展单例 `gfmAutolinkLiteralFromMarkdown.transforms`（会污染同进程内所有使用该依赖实例的代码）；改为 `createParserProcessor()` 内的本地插件 `positionSafeGfm`，在当前 processor 自己的 data 中将 autolink 扩展替换为一个 `transforms` 置空的浅克隆，保持原单例不变（#50）
- `positionSafeGfm` 保留扩展的嵌套数组结构（不 flatten 写回），并要求恰好替换一次，否则显式抛错，避免 `remark-gfm` 升级或重复依赖安装时该 workaround 静默失效；每次 `createParserProcessor()` 产出相互独立的 processor 实例
- 解析行为、公开 API 与 positioned-node 契约完全不变；`parseMd()` 与 `parseMdWithSourceMap().ast` 对代表性语料仍深度一致

### Tests

- 新增 `__tests__/source-map/` 三个测试文件，通过 `getRaw` / `getSourceRange` 黑盒锁定映射不变量（整体范围合法且落在 `[0, markdown.length]`、与 `getRaw` 一致、逐 code unit 非递减、原子段可重叠）、fixer 集成（转义 / 字符引用按完整 token 从右到左替换）与边界用例（跟随 parser 实际输出，独立断言精确 source span）（#49）
- 新增 `__tests__/parser-isolation-bundle.spec.ts`：以依赖外置（`packages: 'external'`）方式临时构建产物，令测试与产物解析到同一个 `mdast-util-gfm-autolink-literal` 单例，验证解析后单例引用与内容均未变（两种 import 顺序、重复 / 交错解析），并直接断言每个 processor 持有各自独立、`transforms` 置空的克隆；`__tests__/parser-isolation.spec.ts` 以公开 API 验证默认语法节点类型、完整 position 与 source-map parity（#50）
- `getRaw` / `getSourceRange` 增加文档归属校验：通过解析后遍历 AST 建立 `WeakSet`，拒绝外来节点（来自另一次 `parseMdWithSourceMap` 调用），不再用外部 offset 静默切当前文档
- `getSourceRange` 增加有限整数校验，`valueStart` / `valueEnd` 必须为有限整数，否则抛 `RangeError`
- 抽取共享模块 `src/remark-config.ts`（`createParserProcessor` / `getParserExtensions`），`parseMd` 与 `parseMdWithSourceMap` 复用同一套插件栈与冻结的 parser 扩展，降低 AST 漂移风险
- 空区间 `[i,i)` 改为单独解析为单一 source point：起点 / 终点 / 某 segment 起点 / literal 段内部均返回准确边界；仅多 code unit 原子段（如 `&Afr;` 的 surrogate pair）内部才抛 `RangeError`，不再把 `[0,0)` 错误变成 `[0,1)` 或误拒原子段的精确起点
- README 示例修正：`A&amp;B` 中 `&amp;` 的半开区间为 `[1, 6)`（原写为 `[2, 5)`）
- 错误类名通过各子类构造函数显式设置（`this.name = 'SourceMapConsistencyError'` 等），不依赖 bundler 的 `--keep-names`；公共 `name` 在任何压缩配置下都稳定

### Tests

- `__tests__/source-map.spec.ts` 补充 P1 / P2 / P4 回归用例，并新增 `parseMd` 与 `parseMdWithSourceMap` 的 AST 一致性 corpus / property 测试（覆盖 GFM、directive、math、frontmatter、混合换行、astral Unicode 等）

## 0.1.2

### Added

- 新增 `ParsedPoint` / `ParsedPosition` / `Positioned<T>` / `PositionedMarkdownRoot` / `PositionedMarkdownNode` 公开类型
- `parseMd` 返回类型收紧为 `PositionedMarkdownRoot`，在 API 边界表达"所有解析节点都带 `position` 与 `start/end.offset`"的运行时契约
- README 增加“位置契约”及修改 AST 时的类型注意事项

### Tests

- 新增 `__tests__/position.spec.ts`，覆盖 frontmatter、GFM、math 和 directive 等插件生成的解析树，递归断言其中每个节点的 `position` 完整
- `__tests__/types/package-exports.{mts,cts}` 验证 `parseMd(...).position.start.offset` 编译为 `number`

## 0.1.0

### Added

- 新增 `MarkdownMath`、`MarkdownInlineMath`、`MarkdownContainerDirective`、`MarkdownLeafDirective`、`MarkdownTextDirective` 等公开 AST 节点类型
- 新增 `MarkdownDirectiveFields` 公共字段接口
- 新增 `stringifyMdAst` 别名，语义更明确

### Changed

- `revertMdAstNode(parseMd(md))` 规范化说明写入 README（不保证恢复原始文本）
- 公开 API 全部添加 `@public` 标签，TSDoc 注释修正
- API Extractor 启用 API report（`etc/parser.api.md`），警告视为错误
- CI 添加 `node-version` matrix（20/22/24）、API report diff 检查
- `engines.node` 设为 `>=20`

### Fixed

- `MarkdownContainerDirective.children` 收窄为 `Array<BlockContent | DefinitionContent>`
- `MarkdownLeafDirective.children` / `MarkdownTextDirective.children` 收窄为 `PhrasingContent[]`

### Documented

- 记录 GFM autolink `transforms` workaround，增加引号内 URL 回归测试
- README 添加维护说明（环境要求、公开 API 管理、CI 检查）

## 0.0.14

- 使用 mdast 标准类型替代 `Parent & any`，提升类型安全性
- 添加 `exports` 字段，支持现代 Node.js 模块解析
- 优化 `files` 配置，移除 source map 和临时文件
- 将 `@types/unist` 移至 devDependencies
- 使用 esbuild 同时生成 CommonJS 和 ESModule 产物
- 升级 TypeScript 4 → 5、@types/node 16 → 20
- 升级 CI 工具链：GitHub Actions v6、pnpm 11

## 0.0.13

- 修复 GFM AST 错误
