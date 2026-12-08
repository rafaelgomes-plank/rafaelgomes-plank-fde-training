// Test helper: the links in server-rendered markup, in document order.
export type RenderedLink = {
  href: string | undefined;
  // Visible text, with inner markup such as icons removed.
  text: string;
  current: boolean;
};

export function renderedLinks(markup: string): RenderedLink[] {
  return [...markup.matchAll(/<a ([^>]*)>(.*?)<\/a>/g)].map(
    ([, attributes, content]) => ({
      href: attributes.match(/href="([^"]+)"/)?.[1],
      text: content.replace(/<[^>]*>/g, "").trim(),
      current: attributes.includes('aria-current="page"'),
    }),
  );
}
