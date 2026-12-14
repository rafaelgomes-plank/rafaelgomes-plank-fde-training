"use client";

import { CheckIcon, CopyIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

const COPIED_MS = 2000;

export function CodeBlock({ children }: { children?: ReactNode }) {
  const pre = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(pre.current?.textContent ?? "");
      setCopied(true);
    } catch {
      // The browser refused: the label keeps saying "Copy code".
    }
  }

  const Icon = copied ? CheckIcon : CopyIcon;

  return (
    <div className="relative">
      <pre
        ref={pre}
        className="code-block overflow-x-auto rounded-lg bg-muted p-4 pr-12 font-mono text-sm [&_code]:bg-transparent [&_code]:p-0"
      >
        {children}
      </pre>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="absolute top-2 right-2"
        aria-label={copied ? "Copied" : "Copy code"}
        onClick={copy}
      >
        <Icon aria-hidden="true" />
      </Button>
    </div>
  );
}
