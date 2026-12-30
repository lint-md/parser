import { fromMarkdown } from 'mdast-util-from-markdown';
import type { Root } from 'mdast';
import type {
  MarkdownCodeNode,
  MarkdownInlineCodeNode,
  MarkdownTextNode,
  ParsedPoint,
  ParsedPosition,
  PositionedMarkdownRoot,
} from '../types';
import { type ParserExtensions, getParserExtensions } from '../remark-config';
import {
  SourceMapConsistencyError,
  SourceMapUnavailableError,
} from './errors';
import { recordingExtension } from './recording-extension';
import type { RecordingState } from './recording-extension';
import type {
  CodeSourceInfo,
  MarkdownSourceMap,
  MarkdownSourceMapSegment,
  MarkdownValueSourceIndex,
  ParsedMarkdownDocument,
} from './types';

// Use the same parser extensions as `parseMd`.
// This keeps tokenizer and mdast extension decisions identical.
// Only replace the mdast handlers needed to record mapped values.
// The replacements mirror the matching `mdast-util-from-markdown` AST behavior.
// All other tokens use the standard handlers.
let markdownExtensions: ParserExtensions | undefined;

interface TraversableNode {
  type: string
  position?: ParsedPosition
  children?: TraversableNode[]
  value?: unknown
  url?: unknown
  checked?: unknown
}

function hasStringField<Field extends 'value' | 'url'>(
  node: TraversableNode,
  field: Field,
): node is TraversableNode & Record<Field, string> {
  return field in node && typeof node[field] === 'string';
}

/**
 * Offsets (UTF-16 code units) of the first code unit of every line in `md`.
 * Handles LF, CR, and CRLF line endings the same way micromark does.
 */
function computeLineStarts(md: string): number[] {
  const starts = [0];
  let i = 0;
  while (i < md.length) {
    const ch = md.charCodeAt(i);
    if (ch === 10 /* \n */) {
      starts.push(i + 1);
      i += 1;
    }
    else if (ch === 13 /* \r */) {
      if (md.charCodeAt(i + 1) === 10 /* \n */) {
        starts.push(i + 2);
        i += 2;
      }
      else {
        starts.push(i + 1);
        i += 1;
      }
    }
    else {
      i += 1;
    }
  }
  return starts;
}

/**
 * Build a {@link ParsedPoint} from an absolute UTF-16 code-unit `offset` into
 * `md`, using the same line/column convention as micromark (columns count
 * UTF-16 code units, CRLF/CR/LF all end a line).
 */
function pointAtOffset(lineStarts: number[], offset: number): ParsedPoint {
  // Find the last line whose start is <= offset.
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lineStarts[mid] <= offset)
      lo = mid;
    else hi = mid - 1;
  }
  const lineStart = lineStarts[lo];
  return {
    line: lo + 1,
    column: offset - lineStart + 1,
    offset,
  };
}

/**
 * Find the segment covering `valueIndex`, or undefined.
 *
 * Segments are ordered, gap-free, and non-overlapping (see {@link
 * RecordingState.segments}), so this binary-searches for the last segment whose
 * `valueStart <= valueIndex`, then confirms `valueIndex < valueEnd`. This keeps
 * each lookup at O(log segments) instead of O(segments), which matters for
 * pathological text nodes with many alternating entity/escape segments queried
 * repeatedly.
 */
function findSegmentIndexAt(
  segs: MarkdownSourceMapSegment[],
  valueIndex: number,
): number | undefined {
  let lo = 0;
  let hi = segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segs[mid].valueStart <= valueIndex)
      lo = mid;
    else hi = mid - 1;
  }
  const seg = segs[lo];
  return seg && valueIndex >= seg.valueStart && valueIndex < seg.valueEnd
    ? lo
    : undefined;
}

function findSegmentAt(
  segs: MarkdownSourceMapSegment[],
  valueIndex: number,
): MarkdownSourceMapSegment | undefined {
  const index = findSegmentIndexAt(segs, valueIndex);
  return index === undefined ? undefined : segs[index];
}

/** Prefix count of source gaps before each segment. */
function buildSourceGapPrefix(segs: MarkdownSourceMapSegment[]): number[] {
  const prefix = [0];
  for (let index = 0; index + 1 < segs.length; index++) {
    prefix.push(
      prefix[index]
      + Number(segs[index].sourceEnd !== segs[index + 1].sourceStart),
    );
  }
  return prefix;
}

/**
 * Realign the segments of the first text node in a GFM task list item.
 *
 * `mdast-util-gfm-task-list-item` removes the whitespace after `[ ]` / `[x]`
 * from that node when the paragraph closes. The segments are recorded before
 * that, so without this step they stay one code unit behind `node.value`.
 */
function realignTaskListItemText(
  item: TraversableNode,
  segments: RecordingState['segments'],
): void {
  const paragraph = item.children?.find(child => child.type === 'paragraph');
  const head = paragraph?.children?.[0];
  const segs = head && segments.get(head);
  if (!segs || segs.length === 0 || !hasStringField(head, 'value'))
    return;

  const removed = segs[segs.length - 1].valueEnd - head.value.length;
  if (removed <= 0)
    return;

  // The removed code unit is a space, a tab, or part of a line ending.
  // It is always at the start of the first literal segment.
  const [first, ...rest] = segs;
  const realigned = rest.map(seg => ({
    ...seg,
    valueStart: seg.valueStart - removed,
    valueEnd: seg.valueEnd - removed,
  }));
  if (first.valueEnd > removed) {
    realigned.unshift({
      ...first,
      valueEnd: first.valueEnd - removed,
      sourceStart: first.sourceStart + removed,
    });
  }
  segments.set(head, realigned);
}

interface RangeResolutionMessages {
  invalidIndices: (valueStart: number, valueEnd: number) => string
  outOfBounds: (valueStart: number, valueEnd: number, valueLength: number) => string
  incomplete: string
  atomicEmpty: string
  nonContiguous: string
}

interface SegmentRangeOptions {
  segments: MarkdownSourceMapSegment[]
  valueLength: number
  valueStart: number
  valueEnd: number
  emptyOffset?: number
  getSourceGapPrefix?: () => number[]
  requireContiguousSource?: boolean
  messages: RangeResolutionMessages
  lineStarts: number[]
}

const sourceRangeMessages: RangeResolutionMessages = {
  invalidIndices: (valueStart, valueEnd) =>
    'getSourceRange: valueStart and valueEnd must be finite integers, '
    + `got [${valueStart}, ${valueEnd})`,
  outOfBounds: (valueStart, valueEnd, valueLength) =>
    `getSourceRange: value range [${valueStart}, ${valueEnd}) is out of `
    + `bounds for a mapped node of length ${valueLength}`,
  incomplete: 'getSourceRange: value range is not fully covered by the source map',
  atomicEmpty: 'getSourceRange: empty range falls inside an atomic construct '
    + '(escape / character reference / normalization) where no accurate '
    + 'source boundary exists',
  nonContiguous: 'getSourceRange: value range crosses non-contiguous source segments',
};

const fieldRangeMessages: RangeResolutionMessages = {
  invalidIndices: () =>
    'getFieldSourceRange: valueStart and valueEnd must be finite integers',
  outOfBounds: (valueStart, valueEnd) =>
    `getFieldSourceRange: value range [${valueStart}, ${valueEnd}) is out of bounds`,
  incomplete: 'getFieldSourceRange: range is not fully mapped',
  atomicEmpty: 'getFieldSourceRange: empty range falls inside an atomic construct',
  nonContiguous: 'getFieldSourceRange: range crosses non-contiguous source segments',
};

function validateValueIndices(
  valueStart: number,
  valueEnd: number,
  messages: RangeResolutionMessages,
): void {
  if (
    !Number.isInteger(valueStart)
    || !Number.isInteger(valueEnd)
    || !Number.isFinite(valueStart)
    || !Number.isFinite(valueEnd)
  ) {
    throw new RangeError(messages.invalidIndices(valueStart, valueEnd));
  }
}

function validateValueBounds(
  valueStart: number,
  valueEnd: number,
  valueLength: number,
  messages: RangeResolutionMessages,
): void {
  if (valueStart < 0 || valueEnd > valueLength || valueStart > valueEnd) {
    throw new RangeError(
      messages.outOfBounds(valueStart, valueEnd, valueLength),
    );
  }
}

function resolveEmptyRange(
  options: SegmentRangeOptions,
): number {
  const {
    segments,
    valueLength,
    valueStart,
    emptyOffset,
    messages,
  } = options;
  if (segments.length === 0) {
    if (valueLength === 0 && valueStart === 0 && emptyOffset !== undefined)
      return emptyOffset;
    throw new RangeError(messages.incomplete);
  }
  if (valueStart === 0)
    return segments[0].sourceStart;
  if (valueStart === valueLength)
    return segments[segments.length - 1].sourceEnd;
  const segment = findSegmentAt(segments, valueStart);
  if (segment && valueStart === segment.valueStart)
    return segment.sourceStart;
  if (segment?.kind === 'literal')
    return segment.sourceStart + valueStart - segment.valueStart;
  throw new RangeError(messages.atomicEmpty);
}

function resolveSegmentRange(options: SegmentRangeOptions): ParsedPosition {
  const {
    segments,
    valueStart,
    valueEnd,
    getSourceGapPrefix,
    requireContiguousSource,
    messages,
    lineStarts,
  } = options;
  const pointRange = (offset: number): ParsedPosition => {
    const point = pointAtOffset(lineStarts, offset);
    return { start: point, end: point };
  };

  if (valueStart === valueEnd)
    return pointRange(resolveEmptyRange(options));
  if (segments.length === 0)
    throw new RangeError(messages.incomplete);

  const startSegmentIndex = findSegmentIndexAt(segments, valueStart);
  const endSegmentIndex = findSegmentIndexAt(segments, valueEnd - 1);
  if (startSegmentIndex === undefined || endSegmentIndex === undefined)
    throw new RangeError(messages.incomplete);
  if (requireContiguousSource && startSegmentIndex !== endSegmentIndex) {
    const prefix = getSourceGapPrefix?.();
    if (!prefix || prefix[endSegmentIndex] !== prefix[startSegmentIndex])
      throw new RangeError(messages.nonContiguous);
  }

  const startSegment = segments[startSegmentIndex];
  const endSegment = segments[endSegmentIndex];

  let startOffset: number;
  if (startSegment.kind !== 'literal')
    startOffset = startSegment.sourceStart;
  else
    startOffset = startSegment.sourceStart + valueStart - startSegment.valueStart;

  let endOffset: number;
  if (endSegment.kind !== 'literal')
    endOffset = endSegment.sourceEnd;
  else
    endOffset = endSegment.sourceStart + (valueEnd - 1) + 1 - endSegment.valueStart;

  return {
    start: pointAtOffset(lineStarts, startOffset),
    end: pointAtOffset(lineStarts, endOffset),
  };
}

/**
 * Shared implementation for {@link parseMdWithSourceMap} and
 * `parseMdxWithSourceMap`.
 */
export const parseWithSourceMap = (
  md: string,
  { micromarkExtensions, fromMarkdownExtensions }: ParserExtensions,
): ParsedMarkdownDocument => {
  const state: RecordingState = {
    source: md,
    segments: new WeakMap(),
    inlineCodeSegments: new WeakMap(),
    codeSegments: new WeakMap(),
    emptyCodeOffsets: new WeakMap(),
    codeSourceInfos: new WeakMap(),
    urlSegments: new WeakMap(),
    emptyUrlOffsets: new WeakMap(),
  };

  const tree = fromMarkdown(md, {
    extensions: micromarkExtensions as any,
    mdastExtensions: [
      ...(fromMarkdownExtensions as any),
      recordingExtension(state),
    ],
  }) as unknown as Root;

  const ast = tree as unknown as PositionedMarkdownRoot;
  let lineStarts: number[] | undefined;

  // The index records ownership and parse-time state for all nodes.
  const owned = new WeakSet<object>();
  const originalValues = new WeakMap<object, string>();
  const originalUrls = new WeakMap<object, string>();
  // Snapshot offsets before consumers can mutate positions.
  // getRaw() must describe the source that originally produced each node.
  const originalOffsets = new WeakMap<object, readonly [number, number]>();
  const sourceGapPrefixes = new WeakMap<MarkdownSourceMapSegment[], number[]>();

  function indexNode(node: TraversableNode): void {
    owned.add(node);
    if (node.type === 'listItem' && typeof node.checked === 'boolean')
      realignTaskListItemText(node, state.segments);
    const mappedSegments = state.segments.get(node)
      || state.inlineCodeSegments.get(node)
      || state.codeSegments.get(node);
    if (mappedSegments) {
      if (hasStringField(node, 'value'))
        originalValues.set(node, node.value);
    }
    if (
      state.urlSegments.has(node)
      && hasStringField(node, 'url')
    ) {
      originalUrls.set(node, node.url);
    }
    const position = node.position;
    if (position && position.start && position.end) {
      originalOffsets.set(node, [position.start.offset, position.end.offset]);
    }
    for (const child of node.children || []) indexNode(child);
  }

  indexNode(ast);

  // The recorded mapping only describes the parsed value. If a consumer
  // modified `node.value` after parsing, any answer would be fabricated —
  // throw a dedicated consistency error instead.
  const assertUnmodified = (node: object): void => {
    const original = originalValues.get(node);
    if (original !== undefined && (node as { value?: string }).value !== original) {
      throw new SourceMapConsistencyError(
        'the mapped node has been modified since parsing; the source '
        + 'map only covers the original parsed value',
      );
    }
  };

  const assertUrlUnmodified = (node: object): void => {
    const original = originalUrls.get(node);
    if (original !== undefined && (node as { url?: string }).url !== original) {
      throw new SourceMapConsistencyError(
        'the mapped url field has been modified since parsing; the source '
        + 'map only covers the original parsed URL',
      );
    }
  };

  const getValueSegments = (
    node: MarkdownTextNode | MarkdownInlineCodeNode | MarkdownCodeNode,
  ): MarkdownSourceMapSegment[] | undefined => {
    if (node.type === 'text')
      return state.segments.get(node);
    if (node.type === 'inlineCode')
      return state.inlineCodeSegments.get(node);
    return state.codeSegments.get(node);
  };

  const getGapPrefix = (segs: MarkdownSourceMapSegment[]): number[] => {
    let prefix = sourceGapPrefixes.get(segs);
    if (!prefix) {
      prefix = buildSourceGapPrefix(segs);
      sourceGapPrefixes.set(segs, prefix);
    }
    return prefix;
  };

  const sourceMap: MarkdownSourceMap = {
    getRaw(node: { type: string }): string {
      if (!owned.has(node as object)) {
        throw new SourceMapUnavailableError(
          'getRaw: the given node does not belong to this document; pass a '
            + 'node from the tree returned by the same parseMdWithSourceMap() call',
        );
      }
      const segs = state.segments.get(node as object);
      if (segs && segs.length > 0) {
        assertUnmodified(node as object);
        // Text nodes with a source map: use the full recorded outer-token
        // span, which covers the complete raw source that produced the value
        // (e.g. '&#0;' includes the trailing ';' even though the parser
        // positions the text node one code unit earlier).
        return md.slice(segs[0].sourceStart, segs[segs.length - 1].sourceEnd);
      }
      if (
        state.inlineCodeSegments.has(node as object)
        || state.codeSegments.has(node as object)
      ) {
        assertUnmodified(node as object);
      }
      if (state.urlSegments.has(node as object))
        assertUrlUnmodified(node as object);
      // Non-mapped nodes: slice with the offsets snapshotted at parse time, so
      // post-parse mutation of `node.position` can't make `getRaw` return the
      // wrong source. A node with no snapshot never had a real source position.
      const offsets = originalOffsets.get(node as object);
      if (!offsets) {
        throw new SourceMapUnavailableError(
          'getRaw: the given node has no source position; it may have been '
            + 'generated by a plugin or added after parsing',
        );
      }
      return md.slice(offsets[0], offsets[1]);
    },

    getValueSourceIndex(
      node: MarkdownTextNode | MarkdownInlineCodeNode | MarkdownCodeNode,
    ): MarkdownValueSourceIndex {
      if (!owned.has(node as object)) {
        throw new SourceMapUnavailableError(
          'getValueSourceIndex: the given node does not belong to this '
            + 'document; pass a node from the tree returned by the same '
            + 'parseMdWithSourceMap() call',
        );
      }
      const segs = getValueSegments(node);
      if (!segs) {
        throw new SourceMapUnavailableError(
          'getValueSourceIndex: no source mapping is available for the given '
            + 'node; it was generated, added after parsing, or is not a '
            + 'supported text, inlineCode, or code node',
        );
      }
      assertUnmodified(node as object);

      const valueLength = node.value.length;
      const emptyOffset = node.type === 'code'
        ? state.emptyCodeOffsets.get(node)
        : undefined;
      let segmentIndex = 0;

      return {
        sourceOffsetAt(valueIndex: number): number {
          assertUnmodified(node as object);
          if (!Number.isInteger(valueIndex) || !Number.isFinite(valueIndex)) {
            throw new RangeError(
              'sourceOffsetAt: valueIndex must be a finite integer, '
                + `got ${valueIndex}`,
            );
          }
          if (valueIndex < 0 || valueIndex > valueLength) {
            throw new RangeError(
              `sourceOffsetAt: valueIndex ${valueIndex} is out of bounds for `
                + `a mapped node of length ${valueLength}`,
            );
          }
          if (segs.length === 0) {
            if (valueLength === 0 && valueIndex === 0 && emptyOffset !== undefined)
              return emptyOffset;
            throw new RangeError(
              'sourceOffsetAt: value boundary is not covered by the source map',
            );
          }
          if (valueIndex === 0)
            return segs[0].sourceStart;
          if (valueIndex === valueLength)
            return segs[segs.length - 1].sourceEnd;

          let segment = segs[segmentIndex];
          if (
            !segment
            || valueIndex < segment.valueStart
            || valueIndex >= segment.valueEnd
          ) {
            if (segment && valueIndex >= segment.valueEnd) {
              while (
                segmentIndex + 1 < segs.length
                && valueIndex >= segs[segmentIndex].valueEnd
              ) {
                segmentIndex++;
              }
              segment = segs[segmentIndex];
            }
            if (
              !segment
              || valueIndex < segment.valueStart
              || valueIndex >= segment.valueEnd
            ) {
              const index = findSegmentIndexAt(segs, valueIndex);
              if (index === undefined) {
                throw new RangeError(
                  'sourceOffsetAt: value boundary is not covered by the source map',
                );
              }
              segmentIndex = index;
              segment = segs[index];
            }
          }

          if (valueIndex === segment.valueStart)
            return segment.sourceStart;
          if (segment.kind === 'literal')
            return segment.sourceStart + valueIndex - segment.valueStart;
          throw new RangeError(
            'sourceOffsetAt: value boundary falls inside an atomic construct '
              + '(escape / character reference / normalization)',
          );
        },
      };
    },

    getSourceRange(
      node: MarkdownTextNode | MarkdownInlineCodeNode | MarkdownCodeNode,
      valueStart: number,
      valueEnd: number,
    ): ParsedPosition {
      if (!owned.has(node as object)) {
        throw new SourceMapUnavailableError(
          'getSourceRange: the given node does not belong to this document; '
            + 'pass a node from the tree returned by the same '
            + 'parseMdWithSourceMap() call',
        );
      }
      validateValueIndices(
        valueStart,
        valueEnd,
        sourceRangeMessages,
      );
      const segs = getValueSegments(node);
      if (!segs) {
        throw new SourceMapUnavailableError(
          'getSourceRange: no source mapping is available for the given '
            + 'node; it was generated, added after parsing, or is not a '
            + 'supported text, inlineCode, or code node',
        );
      }
      assertUnmodified(node as object);
      validateValueBounds(
        valueStart,
        valueEnd,
        node.value.length,
        sourceRangeMessages,
      );
      lineStarts ??= computeLineStarts(md);
      return resolveSegmentRange({
        segments: segs,
        valueLength: node.value.length,
        valueStart,
        valueEnd,
        emptyOffset: node.type === 'code'
          ? state.emptyCodeOffsets.get(node)
          : undefined,
        getSourceGapPrefix: () => getGapPrefix(segs),
        requireContiguousSource: true,
        messages: sourceRangeMessages,
        lineStarts,
      });
    },

    getCodeSourceInfo(node: MarkdownCodeNode): CodeSourceInfo {
      if (!owned.has(node as object)) {
        throw new SourceMapUnavailableError(
          'getCodeSourceInfo: the given node does not belong to this document; '
            + 'pass a node from the tree returned by the same '
            + 'parseMdWithSourceMap() call',
        );
      }
      const info = state.codeSourceInfos.get(node as object);
      if (!info) {
        throw new SourceMapUnavailableError(
          'getCodeSourceInfo: no source structure is available for the given '
            + 'node; it was generated, added after parsing, or is not a block '
            + 'code node',
        );
      }
      if (info.kind === 'indented')
        return { kind: 'indented' };
      lineStarts ??= computeLineStarts(md);
      return {
        kind: 'fenced',
        openingFence: {
          start: pointAtOffset(lineStarts, info.openingFenceStart),
          end: pointAtOffset(lineStarts, info.openingFenceEnd),
        },
        infoInsertPoint: pointAtOffset(lineStarts, info.infoInsertPoint),
      };
    },

    getFieldSourceRange(
      node: { type: 'link' | 'definition'; url: string },
      field: 'url',
      valueStart: number,
      valueEnd: number,
    ): ParsedPosition {
      if (!owned.has(node as object)) {
        throw new SourceMapUnavailableError(
          'getFieldSourceRange: the given node does not belong to this document',
        );
      }
      if (field !== 'url') {
        throw new SourceMapUnavailableError(
          `getFieldSourceRange: no source mapping is available for field ${field}`,
        );
      }
      validateValueIndices(
        valueStart,
        valueEnd,
        fieldRangeMessages,
      );
      const segs = state.urlSegments.get(node as object);
      if (!segs) {
        throw new SourceMapUnavailableError(
          'getFieldSourceRange: no URL source mapping is available for the given node',
        );
      }
      assertUrlUnmodified(node as object);
      validateValueBounds(
        valueStart,
        valueEnd,
        node.url.length,
        fieldRangeMessages,
      );
      lineStarts ??= computeLineStarts(md);
      return resolveSegmentRange({
        segments: segs,
        valueLength: node.url.length,
        valueStart,
        valueEnd,
        emptyOffset: state.emptyUrlOffsets.get(node as object),
        getSourceGapPrefix: () => getGapPrefix(segs),
        requireContiguousSource: true,
        messages: fieldRangeMessages,
        lineStarts,
      });
    },
  };

  return { ast, sourceMap };
};

/**
 * Parse Markdown and additionally produce a sidecar source map that resolves
 * supported normalized-value fields back to the raw Markdown source.
 *
 * The AST is identical to {@link parseMd}. The current version maps
 * `text.value`, `inlineCode.value`, block `code.value`, and the `url` field
 * of `link` and `definition` nodes.
 *
 * @param md - Markdown text.
 * @returns The positioned AST plus a source map.
 *
 * @public
 */
export const parseMdWithSourceMap = (md: string): ParsedMarkdownDocument =>
  parseWithSourceMap(md, markdownExtensions ??= getParserExtensions());
