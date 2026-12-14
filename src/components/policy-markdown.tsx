import Markdown from "react-markdown";

import { markdownElements } from "@/components/markdown-elements";

export function PolicyMarkdown({ children }: { children: string }) {
  return (
    <div className="flex flex-col gap-4 leading-7">
      <Markdown components={markdownElements}>{children}</Markdown>
    </div>
  );
}
