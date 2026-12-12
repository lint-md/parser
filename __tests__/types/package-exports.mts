import {
  parseMd,
  parseMdWithSourceMap,
  revertMdAstNode,
  stringifyMdAst,
  SourceMapError,
  SourceMapConsistencyError,
  SourceMapUnavailableError,
  type SourceMapErrorCode,
  type CodeSourceInfo,
  type FencedCodeSourceInfo,
  type IndentedCodeSourceInfo,
  type MarkdownCodeNode,
  type ParsedMarkdownDocument,
  type MarkdownLinkNode,
  type MarkdownTextNode,
  type MarkdownValueSourceIndex,
  type PositionedMarkdownRoot,
  type PositionedMarkdownNode,
} from '@lint-md/parser';
import {
  parseMdx,
  parseMdxWithSourceMap,
  type MdxFlowExpression,
  type MdxjsEsm,
  type MdxJsxAttribute,
  type MdxJsxAttributeValueExpression,
  type MdxJsxExpressionAttribute,
  type MdxJsxFlowElement,
  type MdxJsxTextElement,
  type MdxTextExpression,
  type ParsedMdxDocument,
  type PositionedMdxRoot,
} from '@lint-md/parser/mdx';

const root = parseMd('# ESM');

const rootOffset: number = root.position.start.offset;
const typedRoot: PositionedMarkdownRoot = root;
const mdxRoot: PositionedMdxRoot = parseMdx('<Card title="Keep  spaces" />');
const mdxDoc: ParsedMdxDocument = parseMdxWithSourceMap(
  'export const name = "MDX"\n\n<Card>Hi</Card>\n\n[Hello {name}](https://example.com)\n\n{1 + 2}',
);
const mdxRootRaw: string = mdxDoc.sourceMap.getRaw(mdxDoc.ast);
void mdxRootRaw;

for (const child of mdxDoc.ast.children) {
  if (child.type === 'mdxjsEsm') {
    const esm: MdxjsEsm = child;
    const estreeBody = esm.data?.estree?.body;
    const esmRaw: string = mdxDoc.sourceMap.getRaw(child);
    void estreeBody;
    void esmRaw;
  }
  if (child.type === 'mdxJsxFlowElement') {
    const flowEl: MdxJsxFlowElement = child;
    const jsxRaw: string = mdxDoc.sourceMap.getRaw(child);
    void jsxRaw;
    for (const attr of flowEl.attributes) {
      if (attr.type === 'mdxJsxAttribute') {
        const named: MdxJsxAttribute = attr;
        if (named.value && typeof named.value === 'object') {
          const exprVal: MdxJsxAttributeValueExpression = named.value;
          void exprVal;
        }
      }
      else {
        const spread: MdxJsxExpressionAttribute = attr;
        void spread;
      }
    }
  }
  if (child.type === 'mdxFlowExpression') {
    const flowExpr: MdxFlowExpression = child;
    const exprRaw: string = mdxDoc.sourceMap.getRaw(child);
    void flowExpr;
    void exprRaw;
  }
  if (child.type === 'paragraph') {
    for (const inline of child.children) {
      if (inline.type === 'mdxJsxTextElement') {
        const textEl: MdxJsxTextElement = inline;
        const textElRaw: string = mdxDoc.sourceMap.getRaw(inline);
        void textEl;
        void textElRaw;
      }
      if (inline.type === 'mdxTextExpression') {
        const textExpr: MdxTextExpression = inline;
        const textExprRaw: string = mdxDoc.sourceMap.getRaw(inline);
        void textExpr;
        void textExprRaw;
      }
      if (inline.type === 'link') {
        const mdxLinkUrlRange = mdxDoc.sourceMap.getFieldSourceRange(
          inline,
          'url',
          0,
          inline.url.length,
        );
        void mdxLinkUrlRange;
      }
    }
  }
}

const firstNode: PositionedMarkdownNode = root.children[0];
const nodeOffset: number = firstNode.position.end.offset;

const markdown: string = revertMdAstNode(root);
const same: boolean = stringifyMdAst === revertMdAstNode;

const doc: ParsedMarkdownDocument = parseMdWithSourceMap('# ESM');
const sourceIndex: MarkdownValueSourceIndex = doc.sourceMap.getValueSourceIndex(
  doc.ast.children[0] as MarkdownTextNode,
);
const sourceOffset: number = sourceIndex.sourceOffsetAt(0);
const urlRange = doc.sourceMap.getFieldSourceRange(
  doc.ast.children[0] as MarkdownLinkNode,
  'url',
  0,
  1,
);
const codeNode = doc.ast.children[0] as MarkdownCodeNode;
const codeSourceInfo: CodeSourceInfo = doc.sourceMap.getCodeSourceInfo(codeNode);

// The three new public types must stay exported.
type ExportedCodeSourceInfo = CodeSourceInfo;
type ExportedFencedCodeSourceInfo = FencedCodeSourceInfo;
type ExportedIndentedCodeSourceInfo = IndentedCodeSourceInfo;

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

// @ts-expect-error segment implementation details are intentionally internal.
type HiddenSegment = import('@lint-md/parser').MarkdownSourceMapSegment;
// @ts-expect-error segment implementation details are intentionally internal.
type HiddenSegmentKind = import('@lint-md/parser').SourceMapSegmentKind;

const consistency = new SourceMapConsistencyError();
const unavailable = new SourceMapUnavailableError();
const asRangeError: RangeError = consistency;
const code: SourceMapErrorCode = unavailable.code;
const isSourceMapError: boolean = unavailable instanceof SourceMapError;

void rootOffset;
void typedRoot;
void mdxRoot;
void mdxDoc;
void firstNode;
void nodeOffset;
void markdown;
void same;
void doc;
void sourceIndex;
void sourceOffset;
void urlRange;
void codeNode;
void codeSourceInfo;
void consistency;
void unavailable;
void asRangeError;
void code;
void isSourceMapError;
