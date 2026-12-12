import type { Program } from 'estree-jsx';
import type {
  BlockContent,
  DefinitionContent,
  Literal,
  Paragraph,
  PhrasingContent,
  Text,
} from 'mdast';
import type { MarkdownRoot, Positioned } from './types';
import type { MarkdownSourceMap } from './source-map/types';

/**
 * MDX expression node occurring in flow (block) position.
 *
 * @public
 */
export interface MdxFlowExpression extends Literal {
  /** Node type. */
  type: 'mdxFlowExpression'
  /** Optional ESTree payload attached by the MDX parser. */
  data?: ({
    /** Program node from estree. */
    estree?: Program | null | undefined
  } & Literal['data']) | undefined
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
  data?: ({
    /** Program node from estree. */
    estree?: Program | null | undefined
  } & Literal['data']) | undefined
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
  data?: ({
    /** Program node from estree. */
    estree?: Program | null | undefined
  } & Literal['data']) | undefined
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
  data?: ({
    /** Program node from estree. */
    estree?: Program | null | undefined
  } & Literal['data']) | undefined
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
  data?: ({
    /** Program node from estree. */
    estree?: Program | null | undefined
  } & Literal['data']) | undefined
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
 * Recursively augments Markdown container nodes with MDX child variants
 * without globally augmenting `mdast`.
 *
 * @public
 */
export type WithMdxChildren<T> = T extends { type: 'root'; children: Array<infer Child> }
  ? Omit<T, 'children'> & {
    children: Array<WithMdxChildren<Child> | MdxjsEsm | MdxFlowExpression | MdxJsxFlowElement>
  }
  : T extends { children: Array<infer Child> }
    ? [Text] extends [Child]
        ? Omit<T, 'children'> & {
          children: Array<WithMdxChildren<Child> | MdxTextExpression | MdxJsxTextElement>
        }
        : [Paragraph] extends [Child]
            ? Omit<T, 'children'> & {
              children: Array<WithMdxChildren<Child> | MdxFlowExpression | MdxJsxFlowElement>
            }
            : Omit<T, 'children'> & {
              children: Array<WithMdxChildren<Child>>
            }
    : T;

/**
 * MDX JSX element node occurring in flow (block) position.
 *
 * @public
 */
export interface MdxJsxFlowElement {
  /** Node type. */
  type: 'mdxJsxFlowElement'
  /** Element tag name, or `null` for JSX fragments. */
  name: string | null
  /** Element attributes and spread expression attributes. */
  attributes: Array<MdxJsxAttribute | MdxJsxExpressionAttribute>
  /** Block, definition, and nested MDX flow child nodes. */
  children: Array<
    WithMdxChildren<BlockContent | DefinitionContent>
    | MdxFlowExpression
    | MdxJsxFlowElement
  >
  /** Optional unist data payload. */
  data?: Literal['data']
  /** Optional source position. */
  position?: Literal['position']
}

/**
 * MDX JSX element node occurring in text (phrasing) position.
 *
 * @public
 */
export interface MdxJsxTextElement {
  /** Node type. */
  type: 'mdxJsxTextElement'
  /** Element tag name, or `null` for JSX fragments. */
  name: string | null
  /** Element attributes and spread expression attributes. */
  attributes: Array<MdxJsxAttribute | MdxJsxExpressionAttribute>
  /** Phrasing and nested MDX inline child nodes. */
  children: Array<
    WithMdxChildren<PhrasingContent>
    | MdxTextExpression
    | MdxJsxTextElement
  >
  /** Optional unist data payload. */
  data?: Literal['data']
  /** Optional source position. */
  position?: Literal['position']
}

/**
 * The MDX root includes ESM, JSX, expressions, and Markdown nodes with
 * non-optional `position` on every tree node, without globally augmenting `mdast`.
 *
 * @public
 */
export type PositionedMdxRoot = Positioned<WithMdxChildren<MarkdownRoot>>;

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
