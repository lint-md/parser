import parser = require('@lint-md/parser');

const doc = parser.parseMdWithSourceMap('# CommonJS');
// @ts-expect-error segment implementation details are intentionally internal.
type HiddenSegment = parser.MarkdownSourceMapSegment;
// @ts-expect-error segment implementation details are intentionally internal.
type HiddenSegmentKind = parser.SourceMapSegmentKind;
// @ts-expect-error MDX types are isolated to the @lint-md/parser/mdx entry.
type HiddenMdxEsm = parser.MdxjsEsm;
// @ts-expect-error MDX types are isolated to the @lint-md/parser/mdx entry.
type HiddenMdxRoot = parser.PositionedMdxRoot;
const raw: string = doc.sourceMap.getRaw(doc.ast.children[0]);
const inlineCodeRaw: string = doc.sourceMap.getRaw(
  doc.ast.children[0] as parser.MarkdownInlineCodeNode,
);
const codeRaw: string = doc.sourceMap.getRaw(
  doc.ast.children[0] as parser.MarkdownCodeNode,
);
const range = doc.sourceMap.getSourceRange(doc.ast.children[0] as parser.MarkdownTextNode, 0, 1);
const inlineCodeRange = doc.sourceMap.getSourceRange(
  doc.ast.children[0] as parser.MarkdownInlineCodeNode,
  0,
  1,
);
const codeRange = doc.sourceMap.getSourceRange(
  doc.ast.children[0] as parser.MarkdownCodeNode,
  0,
  1,
);
const sourceIndex: parser.MarkdownValueSourceIndex = doc.sourceMap.getValueSourceIndex(
  doc.ast.children[0] as parser.MarkdownTextNode,
);
const sourceOffset: number = sourceIndex.sourceOffsetAt(0);
const urlRange = doc.sourceMap.getFieldSourceRange(
  doc.ast.children[0] as parser.MarkdownLinkNode,
  'url',
  0,
  1,
);
const codeNode = doc.ast.children[0] as parser.MarkdownCodeNode;
const codeSourceInfo: parser.CodeSourceInfo =
  doc.sourceMap.getCodeSourceInfo(codeNode);

// The three new public types must stay exported.
type ExportedCodeSourceInfo = parser.CodeSourceInfo;
type ExportedFencedCodeSourceInfo = parser.FencedCodeSourceInfo;
type ExportedIndentedCodeSourceInfo = parser.IndentedCodeSourceInfo;

// A consumer narrows the result with `kind`.
if (codeSourceInfo.kind === 'fenced') {
  const fenceStart: number = codeSourceInfo.openingFence.start.offset;
  const infoOffset: number = codeSourceInfo.infoInsertPoint.offset;
  void fenceStart;
  void infoOffset;
}
else {
  const indentedKind: 'indented' = codeSourceInfo.kind;
  void indentedKind;
}
const consistency = new parser.SourceMapConsistencyError();
const asRangeError: RangeError = new parser.SourceMapUnavailableError();
const isSourceMapError: boolean = consistency instanceof parser.SourceMapError;
const code: parser.SourceMapErrorCode = consistency.code;
void raw;
void inlineCodeRaw;
void range;
void inlineCodeRange;
void codeRange;
void sourceIndex;
void sourceOffset;
void urlRange;
void codeNode;
void codeSourceInfo;
void codeRaw;
void consistency;
void asRangeError;
void isSourceMapError;
void code;

const root = parser.parseMd('# CommonJS');

const rootOffset: number = root.position.start.offset;
const typedRoot: parser.PositionedMarkdownRoot = root;

const firstNode: parser.PositionedMarkdownNode = root.children[0];
const nodeOffset: number = firstNode.position.end.offset;

const markdown: string = parser.revertMdAstNode(root);
const same: boolean = parser.stringifyMdAst === parser.revertMdAstNode;

void rootOffset;
void typedRoot;
void firstNode;
void nodeOffset;
void markdown;
void same;
