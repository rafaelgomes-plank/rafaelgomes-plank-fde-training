// With every "<" escaped, the data can't close its tag early.
export function dataBlock(tag: string, data: unknown): string {
  const json = JSON.stringify(data).replaceAll("<", "\\u003c");
  return `<${tag}>\n${json}\n</${tag}>`;
}
