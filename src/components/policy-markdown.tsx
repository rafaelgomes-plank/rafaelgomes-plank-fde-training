import Link from "next/link";
import { createElement, type ComponentProps } from "react";
import Markdown, { type Components, type ExtraProps } from "react-markdown";

type StyledTag =
  "h2" | "h3" | "ul" | "ol" | "strong" | "blockquote" | "pre" | "code";

// Drops react-markdown's `node` prop, which isn't a DOM attribute.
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

// The page has its own h1.
const components: Components = {
  h1: styled("h2", heading),
  h2: styled("h2", heading),
  h3: styled("h3", "mt-2 text-lg font-semibold"),
  ul: styled("ul", "flex list-disc flex-col gap-1 pl-6"),
  ol: styled("ol", "flex list-decimal flex-col gap-1 pl-6"),
  strong: styled("strong", "font-semibold"),
  blockquote: styled("blockquote", "border-l-2 pl-4 text-muted-foreground"),
  pre: styled(
    "pre",
    "overflow-x-auto rounded-lg bg-muted p-4 font-mono text-sm [&_code]:bg-transparent [&_code]:p-0",
  ),
  code: styled("code", "rounded bg-muted px-1 py-0.5 font-mono text-sm"),
  a: ({ href = "", children, ...rest }) => {
    const props: Omit<typeof rest, "node"> & { node?: unknown } = { ...rest };
    delete props.node;
    // "//host" is another site, not a path.
    return href.startsWith("/") && !href.startsWith("//") ? (
      <Link href={href} {...props} className={linkClass}>
        {children}
      </Link>
    ) : (
      <a href={href} {...props} rel="noopener noreferrer" className={linkClass}>
        {children}
      </a>
    );
  },
};

export function PolicyMarkdown({ children }: { children: string }) {
  return (
    <div className="flex flex-col gap-4 leading-7">
      <Markdown components={components}>{children}</Markdown>
    </div>
  );
}
