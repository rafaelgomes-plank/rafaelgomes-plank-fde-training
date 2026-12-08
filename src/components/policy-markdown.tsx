import Link from "next/link";
import { createElement, type ComponentProps } from "react";
import Markdown, { type Components, type ExtraProps } from "react-markdown";

type StyledTag = "h2" | "h3" | "ul" | "ol" | "strong" | "blockquote" | "code";

// Renders `tag` with theme classes, without react-markdown's `node` prop.
function styled<T extends StyledTag>(tag: T, className: string) {
  return function Styled(props: ComponentProps<T> & ExtraProps) {
    const rest: Record<string, unknown> = { ...props };
    delete rest.node;
    return createElement(tag, { ...rest, className });
  };
}

const linkClass =
  "font-medium underline underline-offset-4 hover:text-muted-foreground";

const heading = "mt-4 text-xl font-semibold tracking-tight";

// The page has its own h1, so a heading in the body starts at h2.
const components: Components = {
  h1: styled("h2", heading),
  h2: styled("h2", heading),
  h3: styled("h3", "mt-2 text-lg font-semibold"),
  ul: styled("ul", "flex list-disc flex-col gap-1 pl-6"),
  ol: styled("ol", "flex list-decimal flex-col gap-1 pl-6"),
  strong: styled("strong", "font-semibold"),
  blockquote: styled("blockquote", "border-l-2 pl-4 text-muted-foreground"),
  code: styled("code", "rounded bg-muted px-1 py-0.5 font-mono text-sm"),
  a: ({ href = "", title, children }) =>
    // Links to other WorkBot pages navigate without a full reload.
    href.startsWith("/") ? (
      <Link href={href} title={title} className={linkClass}>
        {children}
      </Link>
    ) : (
      <a href={href} title={title} className={linkClass}>
        {children}
      </a>
    ),
};

export function PolicyMarkdown({ children }: { children: string }) {
  return (
    <div className="flex flex-col gap-4 leading-7">
      <Markdown components={components}>{children}</Markdown>
    </div>
  );
}
