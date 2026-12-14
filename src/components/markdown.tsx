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

// Memoized: only the text part that is streaming parses again.
export const Markdown = memo(function Markdown({
  children,
}: {
  children: string;
}) {
  const rehypePlugins = useHighlighting(/```|~~~/.test(children));

  return (
    <div className="flex flex-col gap-4 leading-7 wrap-anywhere">
      <ReactMarkdown components={components} rehypePlugins={rehypePlugins}>
        {children}
      </ReactMarkdown>
    </div>
  );
});
