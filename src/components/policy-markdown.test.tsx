import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PolicyMarkdown } from "@/components/policy-markdown";

function render(markdown: string) {
  return renderToStaticMarkup(<PolicyMarkdown>{markdown}</PolicyMarkdown>);
}

describe("PolicyMarkdown", () => {
  it("renders a link to another WorkBot page without rel", () => {
    expect(render("[Travel](/policies/travel)")).toMatch(
      /<a class="[^"]*" href="\/policies\/travel">Travel<\/a>/,
    );
  });

  it.each(["https://example.com", "//example.com"])(
    "renders %s as an external link with rel and its title",
    (href) => {
      const markup = render(`[Site](${href} "Example")`);

      expect(markup).toContain(`href="${href}"`);
      expect(markup).toContain('title="Example"');
      expect(markup).toContain('rel="noopener noreferrer"');
    },
  );

  it("styles code blocks apart from inline code", () => {
    const markup = render("Run `pnpm check`.\n\n```\npnpm build\n```");

    expect(markup).toMatch(/<pre class="[^"]*bg-muted p-4[^"]*"><code/);
    expect(markup).toMatch(/<code class="rounded bg-muted[^"]*">pnpm check/);
  });

  it("does not render raw HTML or javascript: links", () => {
    const markup = render(
      "<script>alert(1)</script>\n\n[x](javascript:alert(1))",
    );

    expect(markup).not.toContain("<script");
    expect(markup).not.toContain("javascript:");
  });
});
