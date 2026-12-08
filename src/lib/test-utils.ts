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
      // React escapes `&` in attributes; undo it to get the real address.
      href: attributes.match(/href="([^"]+)"/)?.[1].replaceAll("&amp;", "&"),
      text: content.replace(/<[^>]*>/g, "").trim(),
      current: attributes.includes('aria-current="page"'),
    }),
  );
}
