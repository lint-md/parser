import { decodeNamedCharacterReference } from 'decode-named-character-reference';
import { decodeNumericCharacterReference } from 'micromark-util-decode-numeric-character-reference';
import type { MarkdownSourceMapSegment } from './types';
import {
  type CompileContext,
  type MicromarkToken,
  type RecordedCodeSourceInfo,
  type RecordedFencedCodeSourceInfo,
  type RecordedIndentedCodeSourceInfo,
  type RecordingState,
  type SegmentMetadata,
  createText,
  point,
} from './recording-types';
import { createInlineCodeRecorder } from './record-inline-code';
import { createCodeBlockRecorder } from './record-code-block';
import { createUrlRecorder } from './record-url';

export type {
  RecordedCodeSourceInfo,
  RecordedFencedCodeSourceInfo,
  RecordedIndentedCodeSourceInfo,
  RecordingState,
};

interface PendingConstruct {
  sourceStart: number
  sourceEnd: number
}

const REPLACEMENT_CHARACTER = '\uFFFD';

/**
 * Build a `mdast` extension that records source mappings during compilation.
 * Its handlers record mappings for `text` and `inlineCode` values.
 * They also record block `code` values.
 * They record link and definition URL destinations.
 *
 * ⚠️ This couples to `mdast-util-from-markdown` / micromark INTERNALS, not the
 * public remark API. Upgrading any parser-sensitive dependency is a parser
 * behavior upgrade — see CONTRIBUTING.md. The undocumented upstream contracts
 * this relies on are:
 *
 * - token event handler names (enter/exit): `data`, `codeText`, `codeTextData`,
 *   `codeFenced`, `codeFencedFence`, `codeFencedFenceSequence`, `codeIndented`,
 *   `codeFlowValue`, `blockQuotePrefix`, `characterEscape` /
 *   `characterEscapeValue`, `characterReference` / `characterReferenceValue`,
 *   `lineEnding`, `autolinkProtocol`, `autolinkEmail`,
 *   `resourceDestinationString`, `definitionDestinationString`, their literal
 *   wrappers, and `resource`.
 * - compile-context fields on `this` ({@link CompileContext}): `stack` (the AST
 *   build stack), `enter` / `exit`, `config.canContainEols` (whether a line
 *   ending is merged into text), and `getData` / `setData`.
 *   The handlers use the `characterReferenceType`, `atHardBreak`, and
 *   `setextHeadingSlurpLineEnding` data keys. They also use `sliceSerialize`.
 * - entity decoding must match remark's own: `decodeNumericCharacterReference` /
 *   `decodeNamedCharacterReference` are pinned to the versions remark uses so
 *   decoding does not drift.
 *
 * If any of the above changes upstream, this extension can silently produce a
 * wrong mapping; the parity + source-map test suites are the guardrail.
 */
export function recordingExtension(state: RecordingState) {
  let pendingConstruct: PendingConstruct | undefined;
  const inlineCode = createInlineCodeRecorder(state);
  const codeBlock = createCodeBlockRecorder(state);
  const url = createUrlRecorder(state);

  const takePendingConstruct = (): PendingConstruct => {
    if (!pendingConstruct) {
      throw new Error('Missing pending source-map construct');
    }
    const construct = pendingConstruct;
    pendingConstruct = undefined;
    return construct;
  };

  const onenterdata = function (this: CompileContext, token: MicromarkToken) {
    const node = this.stack[this.stack.length - 1];
    let tail = node.children[node.children.length - 1];
    if (!tail || tail.type !== 'text') {
      tail = createText();
      tail.position = { start: point(token.start) };
      node.children.push(tail);
    }
    this.stack.push(tail);
    if (!state.segments.has(tail)) {
      state.segments.set(tail, []);
    }
  };

  // For escapes and character references the decoded value is appended by the
  // *value* sub-token, but the source span we must record is the whole
  // construct (backslash + escaped char, or `&`...`;`). Capture the outer
  // token's boundaries on enter so the value-exit can record the full range.
  const onenterConstruct = function (this: CompileContext, token: MicromarkToken) {
    if (pendingConstruct) {
      throw new Error('A source-map construct is already pending');
    }
    pendingConstruct = {
      sourceStart: token.start.offset,
      sourceEnd: token.end.offset,
    };
    onenterdata.call(this, token);
  };

  const onexitdata = function (
    this: CompileContext,
    token: MicromarkToken,
    metadata: SegmentMetadata,
  ): string {
    const tail = this.stack.pop();
    const slice = this.sliceSerialize(token);
    const valueStart = tail.value.length;
    tail.value += slice;
    tail.position.end = point(token.end);
    const segs = state.segments.get(tail);
    if (segs) {
      segs.push({
        valueStart,
        valueEnd: valueStart + slice.length,
        ...metadata,
      });
    }
    return slice;
  };

  const onexitcharacterreferencevalue = function (
    this: CompileContext,
    token: MicromarkToken,
  ) {
    const construct = takePendingConstruct();
    const data = this.sliceSerialize(token);
    const type = this.getData('characterReferenceType') as string | undefined;
    let value: string;
    let kind: MarkdownSourceMapSegment['kind'];
    if (type) {
      value = decodeNumericCharacterReference(
        data,
        type === 'characterReferenceMarkerNumeric' ? 10 : 16,
      );
      this.setData('characterReferenceType');
      // Illegal / null / noncharacter numeric references are normalized by the
      // parser to the Unicode replacement character rather than decoded.
      kind = value === REPLACEMENT_CHARACTER ? 'normalization' : 'character-reference';
    }
    else {
      const decoded = decodeNamedCharacterReference(data);
      value = decoded === false ? data : decoded;
      kind = 'character-reference';
    }
    const tail = this.stack.pop();
    const valueStart = tail.value.length;
    tail.value += value;
    tail.position.end = point(token.end);
    const segs = state.segments.get(tail);
    if (segs) {
      segs.push({
        valueStart,
        valueEnd: valueStart + value.length,
        ...construct,
        kind,
      });
    }
    url.recordSegment({ ...construct, kind }, value.length);
  };

  const onexitlineending = function (this: CompileContext, token: MicromarkToken) {
    const lineEndingLength = this.sliceSerialize(token).length;
    codeBlock.onLineEndingSeen(token, lineEndingLength);
    if (this.getData('atHardBreak')) {
      const tail = this.stack[this.stack.length - 1].children.slice(-1)[0];
      tail.position.end = point(token.end);
      this.setData('atHardBreak');
      return;
    }
    const context = this.stack[this.stack.length - 1];
    if (
      !this.getData('setextHeadingSlurpLineEnding')
      && this.config.canContainEols.includes(context.type)
    ) {
      onenterdata.call(this, token);
      onexitdata.call(this, token, {
        sourceStart: token.start.offset,
        sourceEnd: token.end.offset,
        kind: 'literal',
      });
      inlineCode.recordLineEnding(this, token);
      codeBlock.recordLineEnding(this, token, lineEndingLength);
    }
  };

  const onexitcodeflowvalue = function (this: CompileContext, token: MicromarkToken) {
    onexitdata.call(this, token, {
      sourceStart: token.start.offset,
      sourceEnd: token.end.offset,
      kind: 'literal',
    });
    codeBlock.recordFlowValue(this, token);
  };

  const onexitautolinkprotocol = function (
    this: CompileContext,
    token: MicromarkToken,
  ) {
    onexitdata.call(this, token, {
      sourceStart: token.start.offset,
      sourceEnd: token.end.offset,
      kind: 'literal',
    });
    const node = this.stack[this.stack.length - 1];
    node.url = this.sliceSerialize(token);
  };

  const onexitautolinkemail = function (
    this: CompileContext,
    token: MicromarkToken,
  ) {
    onexitdata.call(this, token, {
      sourceStart: token.start.offset,
      sourceEnd: token.end.offset,
      kind: 'literal',
    });
    const node = this.stack[this.stack.length - 1];
    node.url = `mailto:${this.sliceSerialize(token)}`;
  };

  return {
    enter: {
      codeFenced: codeBlock.enterCodeFenced,
      codeFencedFence: codeBlock.enterCodeFencedFence,
      codeFencedFenceSequence: codeBlock.enterCodeFencedFenceSequence,
      codeIndented: codeBlock.enterCodeIndented,
      codeFlowValue: onenterdata,
      codeText: inlineCode.enterCodeText,
      codeTextData: inlineCode.enterCodeTextData,
      data: onenterdata,
      characterEscape: onenterConstruct,
      characterReference: onenterConstruct,
      autolinkProtocol: onenterdata,
      autolinkEmail: onenterdata,
      definitionDestinationString: url.enterUrlDestination,
      resourceDestinationString: url.enterUrlDestination,
    },
    exit: {
      codeFenced: codeBlock.exitCodeFenced,
      codeFencedFence: codeBlock.exitCodeFencedFence,
      codeFencedFenceSequence: codeBlock.exitCodeFencedFenceSequence,
      codeIndented: codeBlock.exitCodeIndented,
      codeFlowValue: onexitcodeflowvalue,
      codeText: inlineCode.exitCodeText,
      codeTextData: inlineCode.exitCodeTextData,
      data(this: CompileContext, token: MicromarkToken) {
        const metadata: SegmentMetadata = {
          sourceStart: token.start.offset,
          sourceEnd: token.end.offset,
          kind: 'literal',
        };
        const value = onexitdata.call(this, token, metadata);
        url.recordSegment(metadata, value.length);
      },
      characterEscapeValue(this: CompileContext, token: MicromarkToken) {
        const construct = takePendingConstruct();
        const metadata: SegmentMetadata = {
          ...construct,
          kind: 'escape',
        };
        const value = onexitdata.call(this, token, metadata);
        url.recordSegment(metadata, value.length);
      },
      characterReferenceValue: onexitcharacterreferencevalue,
      blockQuotePrefix(this: CompileContext, token: MicromarkToken) {
        codeBlock.recordBlockQuotePrefix(token);
      },
      lineEnding: onexitlineending,
      autolinkProtocol: onexitautolinkprotocol,
      autolinkEmail: onexitautolinkemail,
      definitionDestinationString: url.exitUrlDestination,
      definitionDestinationLiteral: url.exitDestinationLiteral,
      resourceDestinationString: url.exitUrlDestination,
      resourceDestinationLiteral: url.exitDestinationLiteral,
      resource: url.exitResource,
    },
  };
}
