declare module 'mdast' {
  interface FrontmatterContentMap {
    mdxjsEsm: import('@lint-md/parser/mdx').MdxjsEsm;
  }

  interface BlockContentMap {
    mdxFlowExpression: import('@lint-md/parser/mdx').MdxFlowExpression;
    mdxJsxFlowElement: import('@lint-md/parser/mdx').MdxJsxFlowElement;
  }

  interface StaticPhrasingContentMap {
    mdxTextExpression: import('@lint-md/parser/mdx').MdxTextExpression;
    mdxJsxTextElement: import('@lint-md/parser/mdx').MdxJsxTextElement;
  }
}
