import { getMdxParserExtensions } from '../mdx-config';
import { parseWithSourceMap } from '../shared-core';
import type { ParsedMdxDocument } from '../mdx-types';

const mdxExtensions = getMdxParserExtensions();

/** Parse MDX and map Markdown values to source positions. @public */
export const parseMdxWithSourceMap = (mdx: string): ParsedMdxDocument =>
  parseWithSourceMap(mdx, mdxExtensions);
