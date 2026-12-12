import type { MarkdownSourceMapSegment } from './types';
import {
  type CompileContext,
  type MicromarkToken,
  type RecordingState,
  sliceLiteralSegments,
} from './recording-types';

interface CodeValueRecording {
  segments: MarkdownSourceMapSegment[]
  valueLength: number
  hasUnmappableSegment: boolean
}

interface FencedCodeRecording extends CodeValueRecording {
  emptyOffset: number
  sawOpeningLineEnding: boolean
  sawContentAfterOpening: boolean
  sawClosingFence: boolean
  openingIndent: number
  openingFenceStart?: number
  openingFenceEnd?: number
  infoInsertPoint?: number
  closingFenceStart?: number
}

function indentationColumns(source: string, start: number, end: number): number {
  let columns = 0;
  for (let offset = start; offset < end; offset++) {
    const char = source.charCodeAt(offset);
    if (char === 32)
      columns++;
    else if (char === 9)
      columns += 4 - (columns % 4);
    else
      return 0;
  }
  return columns;
}

function skipIndentationColumns(
  source: string,
  start: number,
  end: number,
  columns: number,
): number {
  let offset = start;
  let removed = 0;
  while (offset < end && removed < columns) {
    const char = source.charCodeAt(offset);
    if (char === 32) {
      offset++;
      removed++;
    }
    else if (char === 9) {
      offset++;
      removed += 4 - (removed % 4);
    }
    else {
      break;
    }
  }
  return offset;
}

/** @internal */
export function createCodeBlockRecorder(state: RecordingState) {
  let fencedCodeRecording: FencedCodeRecording | undefined;
  let indentedCodeRecording: CodeValueRecording | undefined;
  let pendingEmptyFencedCode: object | undefined;
  let lineIndentStart = 0;

  const recordCodeSegment = (
    ctx: CompileContext,
    recording: CodeValueRecording | undefined,
    token: MicromarkToken,
  ): void => {
    if (!recording)
      return;
    const serialized = ctx.sliceSerialize(token);
    const valueLength = serialized.length;
    const sourceStart = token.start.offset;
    // A line-ending token can include the next container prefix in its bounds.
    // `sliceSerialize` excludes that prefix from the compiled value.
    const sourceEnd = sourceStart + valueLength;
    // Partially consumed tabs expand into virtual spaces that do not exist
    // verbatim in the raw source; mark the block unmappable rather than
    // fabricating a literal mapping.
    if (
      sourceEnd > token.end.offset
      || state.source.slice(sourceStart, sourceEnd) !== serialized
    ) {
      recording.hasUnmappableSegment = true;
      recording.valueLength += valueLength;
      return;
    }
    const previous = recording.segments[recording.segments.length - 1];
    if (
      previous
      && previous.sourceEnd === sourceStart
      && previous.valueEnd === recording.valueLength
    ) {
      previous.valueEnd += valueLength;
      previous.sourceEnd = sourceEnd;
    }
    else {
      recording.segments.push({
        valueStart: recording.valueLength,
        valueEnd: recording.valueLength + valueLength,
        sourceStart,
        sourceEnd,
        kind: 'literal',
      });
    }
    recording.valueLength += valueLength;
  };

  const enterCodeFenced = function (this: CompileContext, token: MicromarkToken) {
    if (fencedCodeRecording) {
      throw new Error('A fenced code source map is already being recorded');
    }
    this.enter({ type: 'code', lang: null, meta: null, value: '' }, token);
    fencedCodeRecording = {
      segments: [],
      valueLength: 0,
      hasUnmappableSegment: false,
      emptyOffset: token.start.offset,
      sawOpeningLineEnding: false,
      sawContentAfterOpening: false,
      sawClosingFence: false,
      openingIndent: indentationColumns(
        state.source,
        lineIndentStart,
        token.start.offset,
      ),
    };
  };

  const enterCodeFencedFenceSequence = function (
    this: CompileContext,
    token: MicromarkToken,
  ) {
    // The parser enters the opening fence sequence before it sets
    // `flowCodeInside`. So this is the only fence sequence seen while that flag
    // is false. The token spans the backtick or tilde run exactly.
    if (fencedCodeRecording && !this.getData('flowCodeInside')) {
      fencedCodeRecording.openingFenceStart = token.start.offset;
      fencedCodeRecording.openingFenceEnd = token.end.offset;
    }
  };

  const enterCodeFencedFence = function (
    this: CompileContext,
    token: MicromarkToken,
  ) {
    if (this.getData('flowCodeInside') && fencedCodeRecording)
      fencedCodeRecording.closingFenceStart = token.start.offset;
  };

  const exitCodeFencedFence = function (
    this: CompileContext,
    token: MicromarkToken,
  ) {
    if (this.getData('flowCodeInside')) {
      if (fencedCodeRecording)
        fencedCodeRecording.sawClosingFence = true;
      return;
    }
    this.buffer();
    this.setData('flowCodeInside', true);
    if (fencedCodeRecording) {
      // The opening fence token spans the opening fence line. It ends before
      // the line ending. That end is where an inserted info string belongs.
      // Reuse it for the empty-value boundary too; a later line ending may
      // move `emptyOffset` forward.
      fencedCodeRecording.emptyOffset = token.end.offset;
      fencedCodeRecording.infoInsertPoint = token.end.offset;
    }
  };

  const exitCodeFencedFenceSequence = function (
    this: CompileContext,
    token: MicromarkToken,
  ) {
    if (
      this.getData('flowCodeInside')
      && fencedCodeRecording
      && !fencedCodeRecording.sawContentAfterOpening
    ) {
      const closingStart = fencedCodeRecording.closingFenceStart
        ?? token.start.offset;
      fencedCodeRecording.emptyOffset = skipIndentationColumns(
        state.source,
        closingStart,
        token.start.offset,
        fencedCodeRecording.openingIndent,
      );
    }
  };

  const exitCodeFenced = function (this: CompileContext, token: MicromarkToken) {
    const data = this.resume();
    const node = this.stack[this.stack.length - 1];
    if (!node || node.type !== 'code') {
      throw new Error('Expected code node while recording fenced code');
    }
    const value = data.replace(/^(\r?\n|\r)|(\r?\n|\r)$/g, '');
    node.value = value;
    const recording = fencedCodeRecording;
    fencedCodeRecording = undefined;
    if (!recording) {
      throw new Error('Missing fenced code source-map recording');
    }
    const leadingLineEnding = /^(\r?\n|\r)/.exec(data)?.[0].length ?? 0;
    const segments = recording.hasUnmappableSegment
      ? undefined
      : sliceLiteralSegments(
        recording.segments,
        leadingLineEnding,
        leadingLineEnding + value.length,
      );
    if (segments) {
      state.codeSegments.set(node, segments);
      state.emptyCodeOffsets.set(node, recording.emptyOffset);
    }
    if (
      recording.openingFenceStart !== undefined
      && recording.openingFenceEnd !== undefined
      && recording.infoInsertPoint !== undefined
    ) {
      state.codeSourceInfos.set(node, {
        kind: 'fenced',
        openingFenceStart: recording.openingFenceStart,
        openingFenceEnd: recording.openingFenceEnd,
        infoInsertPoint: recording.infoInsertPoint,
      });
    }
    if (
      value.length === 0
      && !recording.sawOpeningLineEnding
      && !recording.sawClosingFence
    ) {
      pendingEmptyFencedCode = node;
    }
    this.setData('flowCodeInside');
    this.exit(token);
  };

  const enterCodeIndented = function (this: CompileContext, token: MicromarkToken) {
    if (indentedCodeRecording) {
      throw new Error('An indented code source map is already being recorded');
    }
    this.enter({ type: 'code', lang: null, meta: null, value: '' }, token);
    this.buffer();
    indentedCodeRecording = {
      segments: [],
      valueLength: 0,
      hasUnmappableSegment: false,
    };
  };

  const exitCodeIndented = function (this: CompileContext, token: MicromarkToken) {
    const data = this.resume();
    const node = this.stack[this.stack.length - 1];
    if (!node || node.type !== 'code') {
      throw new Error('Expected code node while recording indented code');
    }
    const value = data.replace(/(\r?\n|\r)$/g, '');
    node.value = value;
    const recording = indentedCodeRecording;
    indentedCodeRecording = undefined;
    if (!recording) {
      throw new Error('Missing indented code source-map recording');
    }
    const segments = recording.hasUnmappableSegment
      ? undefined
      : sliceLiteralSegments(
        recording.segments,
        0,
        value.length,
      );
    if (segments)
      state.codeSegments.set(node, segments);
    state.codeSourceInfos.set(node, { kind: 'indented' });
    this.exit(token);
  };

  const onLineEndingSeen = (
    token: MicromarkToken,
    lineEndingLength: number,
  ): void => {
    const lineEndingEnd = token.start.offset + lineEndingLength;
    if (pendingEmptyFencedCode) {
      state.emptyCodeOffsets.set(pendingEmptyFencedCode, lineEndingEnd);
      pendingEmptyFencedCode = undefined;
    }
    lineIndentStart = lineEndingEnd;
  };

  const recordLineEnding = (
    ctx: CompileContext,
    token: MicromarkToken,
    lineEndingLength: number,
  ): void => {
    if (fencedCodeRecording) {
      if (!fencedCodeRecording.sawOpeningLineEnding) {
        const lineEndingEnd = token.start.offset + lineEndingLength;
        fencedCodeRecording.emptyOffset = Math.max(
          token.end.offset,
          lineEndingEnd,
        );
        fencedCodeRecording.sawOpeningLineEnding = true;
      }
      else {
        fencedCodeRecording.sawContentAfterOpening = true;
      }
      recordCodeSegment(ctx, fencedCodeRecording, token);
    }
    recordCodeSegment(ctx, indentedCodeRecording, token);
  };

  const recordFlowValue = (ctx: CompileContext, token: MicromarkToken): void => {
    if (fencedCodeRecording)
      fencedCodeRecording.sawContentAfterOpening = true;
    recordCodeSegment(ctx, fencedCodeRecording, token);
    recordCodeSegment(ctx, indentedCodeRecording, token);
  };

  const recordBlockQuotePrefix = (token: MicromarkToken): void => {
    lineIndentStart = token.end.offset;
  };

  return {
    enterCodeFenced,
    enterCodeFencedFence,
    enterCodeFencedFenceSequence,
    exitCodeFencedFence,
    exitCodeFencedFenceSequence,
    exitCodeFenced,
    enterCodeIndented,
    exitCodeIndented,
    onLineEndingSeen,
    recordLineEnding,
    recordFlowValue,
    recordBlockQuotePrefix,
  };
}
