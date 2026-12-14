import { existsSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const appDir = fileURLToPath(new URL(".", import.meta.url));

// Every URL an App Router page.* file serves; route groups add no segment.
function pageRoutes(dir = appDir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pageRoutes(path);
    if (!/^page\.(tsx?|jsx?|mdx)$/.test(entry.name)) return [];
    const segments = relative(appDir, dir)
      .split(sep)
      .filter((segment) => segment && !/^\(.*\)$/.test(segment));
    return [`/${segments.join("/")}`];
  });
}

describe("app routes", () => {
  it("serves the personal settings and the admin settings on their own pages", () => {
    const routes = pageRoutes();

    expect(routes).toContain("/admin/settings");
    expect(routes).toContain("/settings");
    expect(existsSync(join(appDir, "not-found.tsx"))).toBe(true);
  });
});
