import type { MarkdownSourceMapSegment } from './types';
import type {
  CompileContext,
  MicromarkToken,
  RecordingState,
  SegmentMetadata,
} from './recording-types';

interface UrlRecording {
  segments: MarkdownSourceMapSegment[]
  valueLength: number
}

/** @internal */
export function createUrlRecorder(state: RecordingState) {
  let urlRecording: UrlRecording | undefined;

  const recordSegment = (
    metadata: SegmentMetadata,
    valueLength: number,
  ): void => {
    if (!urlRecording)
      return;
    const previous = urlRecording.segments[urlRecording.segments.length - 1];
    if (
      metadata.kind === 'literal'
      && previous?.kind === 'literal'
      && previous.sourceEnd === metadata.sourceStart
      && previous.valueEnd === urlRecording.valueLength
    ) {
      previous.valueEnd += valueLength;
      previous.sourceEnd = metadata.sourceEnd;
    }
    else {
      urlRecording.segments.push({
        valueStart: urlRecording.valueLength,
        valueEnd: urlRecording.valueLength + valueLength,
        ...metadata,
      });
    }
    urlRecording.valueLength += valueLength;
  };

  const enterUrlDestination = function (this: CompileContext) {
    if (urlRecording) {
      throw new Error('A URL source map is already being recorded');
    }
    this.buffer();
    urlRecording = {
      segments: [],
      valueLength: 0,
    };
  };

  const exitUrlDestination = function (
    this: CompileContext,
    token: MicromarkToken,
  ) {
    const url = this.resume();
    const node = this.stack[this.stack.length - 1];
    node.url = url;
    const recording = urlRecording;
    urlRecording = undefined;
    if (!recording) {
      throw new Error('Missing URL source-map recording');
    }
    if (node.type === 'link' || node.type === 'definition') {
      if (recording.valueLength === url.length) {
        state.urlSegments.set(node, recording.segments);
        if (url.length === 0)
          state.emptyUrlOffsets.set(node, token.start.offset);
      }
    }
  };

  const exitDestinationLiteral = function (
    this: CompileContext,
    token: MicromarkToken,
  ) {
    const node = this.stack[this.stack.length - 1];
    if (
      (node.type === 'link' || node.type === 'definition')
      && node.url === ''
      && !state.urlSegments.has(node)
    ) {
      state.urlSegments.set(node, []);
      state.emptyUrlOffsets.set(node, token.start.offset + 1);
    }
  };

  // The parser emits no destination token for `[label]()`. The confirmed
  // resource token still gives us the accurate point immediately before its
  // closing `)`. Preserve the standard handler's `inReference` cleanup too.
  const exitResource = function (
    this: CompileContext,
    token: MicromarkToken,
  ) {
    this.setData('inReference');
    const node = this.stack[this.stack.length - 1];
    if (
      node.type === 'link'
      && node.url === ''
      && !state.urlSegments.has(node)
    ) {
      const emptyOffset = token.end.offset - 1;
      state.urlSegments.set(node, []);
      state.emptyUrlOffsets.set(node, emptyOffset);
    }
  };

  return {
    enterUrlDestination,
    exitUrlDestination,
    exitDestinationLiteral,
    exitResource,
    recordSegment,
  };
}
