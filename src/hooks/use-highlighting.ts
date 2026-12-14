import type { ComponentProps } from "react";
import { useEffect, useSyncExternalStore } from "react";
import type ReactMarkdown from "react-markdown";

type Plugins = NonNullable<
  ComponentProps<typeof ReactMarkdown>["rehypePlugins"]
>;

let plugins: Plugins = [];
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getPlugins = () => plugins;

export async function loadHighlighting() {
  const { default: rehypeHighlight } = await import("rehype-highlight");
  if (plugins.length > 0) return;
  plugins = [rehypeHighlight];
  listeners.forEach((listener) => listener());
}

// Downloads the highlighter the first time it's needed; code shows plain until then.
export function useHighlighting(needed: boolean): Plugins {
  useEffect(() => {
    if (needed) loadHighlighting().catch(() => {});
  }, [needed]);
  return useSyncExternalStore(subscribe, getPlugins, getPlugins);
}
