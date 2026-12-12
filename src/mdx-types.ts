import type {
  BlockContent,
  DefinitionContent,
  Literal,
  Parent,
  PhrasingContent,
} from 'mdast';
import type { MarkdownRoot, Positioned } from './types';
import type { MarkdownSourceMap } from './source-map/types';

/**
 * Optional ESTree payload attached by the MDX parser.
 *
 * @public
 */
export interface MdxEstreeData {
  /** Parsed ESTree Program node attached by the MDX parser, when present. */
  estree?: unknown
  /** Additional ecosystem-specific node metadata. */
  [key: string]: unknown
}

/**
 * MDX expression node occurring in flow (block) position.
 *
 * @public
 */
export interface MdxFlowExpression extends Literal {
  /** Node type. */
  type: 'mdxFlowExpression'
  /** Optional ESTree payload attached by the MDX parser. */
  data?: MdxEstreeData | undefined
}

/**
 * MDX expression node occurring in text (phrasing) position.
 *
 * @public
 */
export interface MdxTextExpression extends Literal {
  /** Node type. */
  type: 'mdxTextExpression'
  /** Optional ESTree payload attached by the MDX parser. */
  data?: MdxEstreeData | undefined
}

/**
 * MDX ESM (`import` / `export`) statement node.
 *
 * @public
 */
export interface MdxjsEsm extends Literal {
  /** Node type. */
  type: 'mdxjsEsm'
  /** Optional ESTree payload attached by the MDX parser. */
  data?: MdxEstreeData | undefined
}

/**
 * MDX JSX attribute value set to a JavaScript expression.
 *
 * @public
 */
export interface MdxJsxAttributeValueExpression extends Literal {
  /** Node type. */
  type: 'mdxJsxAttributeValueExpression'
  /** Optional ESTree payload attached by the MDX parser. */
  data?: MdxEstreeData | undefined
}

/**
 * MDX JSX spread expression attribute (such as `{...props}`).
 *
 * @public
 */
export interface MdxJsxExpressionAttribute extends Literal {
  /** Node type. */
  type: 'mdxJsxExpressionAttribute'
  /** Optional ESTree payload attached by the MDX parser. */
  data?: MdxEstreeData | undefined
}

/**
 * Named MDX JSX attribute node.
 *
 * @public
 */
export interface MdxJsxAttribute {
  /** Node type. */
  type: 'mdxJsxAttribute'
  /** Attribute name. */
  name: string
  /** Attribute value (literal string, expression node, or `null` for boolean shorthand). */
  value?: MdxJsxAttributeValueExpression | string | null | undefined
  /** Optional unist data payload. */
  data?: Literal['data']
  /** Optional source position (typically absent on MDX JSX attributes). */
  position?: Literal['position']
}

/**
 * MDX JSX element node occurring in flow (block) position.
 *
 * @public
 */
export interface MdxJsxFlowElement extends Parent {
  /** Node type. */
  type: 'mdxJsxFlowElement'
  /** Element tag name, or `null` for JSX fragments. */
  name: string | null
  /** Element attributes and spread expression attributes. */
  attributes: Array<MdxJsxAttribute | MdxJsxExpressionAttribute>
  /** Block and definition child nodes. */
  children: Array<BlockContent | DefinitionContent>
}

/**
 * MDX JSX element node occurring in text (phrasing) position.
 *
 * @public
 */
export interface MdxJsxTextElement extends Parent {
  /** Node type. */
  type: 'mdxJsxTextElement'
  /** Element tag name, or `null` for JSX fragments. */
  name: string | null
  /** Element attributes and spread expression attributes. */
  attributes: Array<MdxJsxAttribute | MdxJsxExpressionAttribute>
  /** Phrasing child nodes. */
  children: PhrasingContent[]
}

/**
 * The MDX root includes ESM, JSX, expressions, and Markdown nodes.
 *
 * @public
 */
export type PositionedMdxRoot = Positioned<MarkdownRoot>;

/**
 * Result of {@link parseMdxWithSourceMap}.
 *
 * @public
 */
export interface ParsedMdxDocument {
  /** The positioned MDX AST. */
  ast: PositionedMdxRoot
  /** Source map for supported Markdown fields. */
  sourceMap: MarkdownSourceMap
}
