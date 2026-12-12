/**
 * Internal shared core bundled once into `dist/lint-md-parser-core.{cjs,mjs}`
 * and imported by both the default Markdown entry and the `./mdx` entry.
 *
 * Keeping the Markdown parser stack, source-map builder, and error classes in
 * a single runtime chunk avoids duplicating ~190 KB across entries and ensures
 * `instanceof SourceMapError` works consistently across entry points.
 *
 * @internal
 */
export {
  createParserProcessor,
  getParserExtensions,
  getProcessorExtensions,
  type ParserExtensions,
} from './remark-config';
export { parseMdWithSourceMap, parseWithSourceMap } from './source-map/build-source-map';
export {
  SourceMapError,
  SourceMapConsistencyError,
  SourceMapUnavailableError,
  type SourceMapErrorCode,
} from './source-map/errors';
