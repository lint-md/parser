import type { ParsedPoint } from '../types';
import type { MarkdownSourceMapSegment } from './types';

/**
 * Parser-recorded structure of a fenced `code` node. All offsets are absolute
 * UTF-16 offsets into the original Markdown.
 *
 * @internal
 */
export interface RecordedFencedCodeSourceInfo {
  kind: 'fenced'
  /** Offset of the first character of the opening fence sequence. */
  openingFenceStart: number
  /** Offset just after the opening fence sequence. */
  openingFenceEnd: number
  /** Offset at the end of the opening fence line, before its line ending. */
  infoInsertPoint: number
}

/** Parser-recorded structure of an indented `code` node. @internal */
export interface RecordedIndentedCodeSourceInfo {
  kind: 'indented'
}

/** @internal */
export type RecordedCodeSourceInfo =
  | RecordedFencedCodeSourceInfo
  | RecordedIndentedCodeSourceInfo;

/** @internal */
export interface RecordingState {
  /** Markdown source used for parser-confirmed indentation spans. */
  source: string
  /** text node -> ordered, gap-free, non-overlapping segments. */
  segments: WeakMap<object, MarkdownSourceMapSegment[]>
  /** inlineCode node -> parser-recorded value segments. */
  inlineCodeSegments: WeakMap<object, MarkdownSourceMapSegment[]>
  /** code node -> parser-recorded value segments. */
  codeSegments: WeakMap<object, MarkdownSourceMapSegment[]>
  /** code node -> source point for an empty value. */
  emptyCodeOffsets: WeakMap<object, number>
  /** code node -> parser-recorded fenced / indented structure. */
  codeSourceInfos: WeakMap<object, RecordedCodeSourceInfo>
  /** link / definition node -> normalized URL segments. */
  urlSegments: WeakMap<object, MarkdownSourceMapSegment[]>
  /** link / definition node -> source point for an empty URL. */
  emptyUrlOffsets: WeakMap<object, number>
}

/** @internal */
export interface SegmentMetadata {
  sourceStart: number
  sourceEnd: number
  kind: MarkdownSourceMapSegment['kind']
}

/** @internal */
export interface MicromarkPoint {
  line: number
  column: number
  offset: number
}

/** @internal */
export interface MicromarkToken {
  start: MicromarkPoint
  end: MicromarkPoint
}

/** @internal */
export interface CompileContext {
  stack: Array<any>
  config: { canContainEols: string[] }
  enter: (node: Record<string, unknown>, token: MicromarkToken) => void
  exit: (token: MicromarkToken) => void
  getData: (key: string) => unknown
  setData: (key: string, value?: unknown) => void
  sliceSerialize: (token: MicromarkToken) => string
  buffer: () => void
  resume: () => string
}

/** @internal */
export const point = (d: MicromarkPoint): ParsedPoint => ({
  line: d.line,
  column: d.column,
  offset: d.offset,
});

/** @internal */
export const createText = () => ({ type: 'text', value: '' });

/** @internal */
export function sliceLiteralSegments(
  segments: MarkdownSourceMapSegment[],
  valueStart: number,
  valueEnd: number,
): MarkdownSourceMapSegment[] | undefined {
  const result: MarkdownSourceMapSegment[] = [];
  for (const segment of segments) {
    const start = Math.max(segment.valueStart, valueStart);
    const end = Math.min(segment.valueEnd, valueEnd);
    if (start >= end)
      continue;
    const sourceStart = segment.sourceStart + start - segment.valueStart;
    const sourceEnd = segment.sourceStart + end - segment.valueStart;
    const previous = result[result.length - 1];
    if (
      previous
      && previous.sourceEnd === sourceStart
      && previous.valueEnd === start - valueStart
    ) {
      previous.valueEnd = end - valueStart;
      previous.sourceEnd = sourceEnd;
    }
    else {
      result.push({
        valueStart: start - valueStart,
        valueEnd: end - valueStart,
        sourceStart,
        sourceEnd,
        kind: 'literal',
      });
    }
  }
  let mappedLength = 0;
  for (const segment of result) {
    if (segment.valueStart !== mappedLength)
      return undefined;
    mappedLength = segment.valueEnd;
  }
  return mappedLength === valueEnd - valueStart ? result : undefined;
}
