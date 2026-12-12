export { parseMd, revertMdAstNode, revertMdAstNode as stringifyMdAst } from './parse-md';
export {
  parseMdWithSourceMap,
  SourceMapError,
  SourceMapConsistencyError,
  SourceMapUnavailableError,
  type SourceMapErrorCode,
} from './shared-core';

export * from './types';
export type {
  CodeSourceInfo,
  FencedCodeSourceInfo,
  IndentedCodeSourceInfo,
  MarkdownSourceMap,
  MarkdownValueSourceIndex,
  ParsedMarkdownDocument,
} from './source-map/types';
