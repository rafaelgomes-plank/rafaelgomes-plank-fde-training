"use client";

import { memo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";

import { CodeBlock } from "@/components/code-block";
import { markdownElements } from "@/components/markdown-elements";
import { useHighlighting } from "@/hooks/use-highlighting";

const components: Components = {
  ...markdownElements,
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
  // A page the model read could leak the chat through an image's URL.
  img: ({ alt }) => alt,
};

type MarkdownProps = {
  children: string;
  // Code stays plain while it streams, since each update would highlight it all again.
  streaming: boolean;
};

// Memoized: only the text part that is streaming parses again.
export const Markdown = memo(function Markdown({
  children,
  streaming,
}: MarkdownProps) {
  const highlighting = useHighlighting(/```|~~~/.test(children));
  const rehypePlugins = streaming ? undefined : highlighting;

  return (
    <div className="flex flex-col gap-4 leading-7 wrap-anywhere">
      <ReactMarkdown components={components} rehypePlugins={rehypePlugins}>
        {children}
      </ReactMarkdown>
    </div>
  );
});
