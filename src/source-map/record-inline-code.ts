import type { MarkdownSourceMapSegment } from './types';
import {
  type CompileContext,
  type MicromarkToken,
  type RecordingState,
  createText,
  point,
  sliceLiteralSegments,
} from './recording-types';

// Match mdast-util-gfm-table's codeText exit handler and keep escaped pipes atomic.
function unescapeTableCode(
  value: string,
  segments: MarkdownSourceMapSegment[],
): { value: string; segments: MarkdownSourceMapSegment[] | undefined } {
  const parts: string[] = [];
  const mapped: MarkdownSourceMapSegment[] = [];
  let sourceIndex = 0;
  let valueIndex = 0;
  let complete = true;

  function appendLiteral(end: number): void {
    parts.push(value.slice(sourceIndex, end));
    const literal = sliceLiteralSegments(segments, sourceIndex, end);
    if (!literal)
      complete = false;
    else {
      for (const segment of literal) {
        mapped.push({
          ...segment,
          valueStart: valueIndex + segment.valueStart,
          valueEnd: valueIndex + segment.valueEnd,
        });
      }
    }
    valueIndex += end - sourceIndex;
    sourceIndex = end;
  }

  for (const match of value.matchAll(/\\([\\|])/g)) {
    if (match[1] !== '|')
      continue;
    appendLiteral(match.index);
    const escaped = sliceLiteralSegments(segments, sourceIndex, sourceIndex + 2);
    if (!escaped || escaped.length !== 1)
      complete = false;
    else {
      mapped.push({
        valueStart: valueIndex,
        valueEnd: valueIndex + 1,
        sourceStart: escaped[0].sourceStart,
        sourceEnd: escaped[0].sourceEnd,
        kind: 'escape',
      });
    }
    parts.push('|');
    valueIndex++;
    sourceIndex += 2;
  }

  appendLiteral(value.length);
  return { value: parts.join(''), segments: complete ? mapped : undefined };
}

/** @internal */
export function createInlineCodeRecorder(state: RecordingState) {
  let inlineCodeSegments: MarkdownSourceMapSegment[] | undefined;

  const inlineCodeValueLength = (): number => {
    const tail = inlineCodeSegments?.[inlineCodeSegments.length - 1];
    return tail?.valueEnd ?? 0;
  };

  const recordSegment = (ctx: CompileContext, token: MicromarkToken): void => {
    if (!inlineCodeSegments)
      return;
    const valueLength = ctx.sliceSerialize(token).length;
    const previous = inlineCodeSegments[inlineCodeSegments.length - 1];
    if (
      previous
      && previous.sourceEnd === token.start.offset
    ) {
      previous.valueEnd += valueLength;
      previous.sourceEnd = token.end.offset;
      return;
    }
    const valueStart = inlineCodeValueLength();
    inlineCodeSegments.push({
      valueStart,
      valueEnd: valueStart + valueLength,
      sourceStart: token.start.offset,
      sourceEnd: token.end.offset,
      kind: 'literal',
    });
  };

  const enterCodeText = function (this: CompileContext, token: MicromarkToken) {
    if (inlineCodeSegments) {
      throw new Error('An inline code source map is already being recorded');
    }
    this.enter({ type: 'inlineCode', value: '' }, token);
    this.buffer();
    inlineCodeSegments = [];
  };

  const enterCodeTextData = function (this: CompileContext, token: MicromarkToken) {
    const node = this.stack[this.stack.length - 1];
    let tail = node.children[node.children.length - 1];
    if (!tail || tail.type !== 'text') {
      tail = createText();
      tail.position = { start: point(token.start) };
      node.children.push(tail);
    }
    this.stack.push(tail);
  };

  const exitCodeTextData = function (this: CompileContext, token: MicromarkToken) {
    const tail = this.stack.pop();
    const slice = this.sliceSerialize(token);
    tail.value += slice;
    tail.position.end = point(token.end);
    recordSegment(this, token);
  };

  const exitCodeText = function (this: CompileContext, token: MicromarkToken) {
    const rawValue = this.resume();
    const node = this.stack[this.stack.length - 1];
    const segments = inlineCodeSegments;
    const mappedValueLength = inlineCodeValueLength();
    inlineCodeSegments = undefined;
    if (this.getData('inTable') && rawValue.includes('\\|')) {
      const normalized = unescapeTableCode(rawValue, segments || []);
      node.value = normalized.value;
      if (mappedValueLength === rawValue.length && normalized.segments) {
        state.inlineCodeSegments.set(node, normalized.segments);
      }
    }
    else {
      node.value = rawValue;
      if (segments && mappedValueLength === rawValue.length) {
        state.inlineCodeSegments.set(node, segments);
      }
    }
    this.exit(token);
  };

  return {
    enterCodeText,
    enterCodeTextData,
    exitCodeTextData,
    exitCodeText,
    recordLineEnding: recordSegment,
  };
}
