import { memo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeHighlight from "rehype-highlight";

import { CodeBlock } from "@/components/code-block";
import { markdownElements } from "@/components/markdown-elements";

const components: Components = {
  ...markdownElements,
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
};

const rehypePlugins = [rehypeHighlight];

// Memoized: only the text part that is streaming parses again.
export const Markdown = memo(function Markdown({
  children,
}: {
  children: string;
}) {
  return (
    <div className="flex flex-col gap-4 leading-7 wrap-anywhere">
      <ReactMarkdown components={components} rehypePlugins={rehypePlugins}>
        {children}
      </ReactMarkdown>
    </div>
  );
});
