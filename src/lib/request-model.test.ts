import { describe, expect, it } from "vitest";

import { newWorkRequestSchema } from "@/lib/request-model";

describe("newWorkRequestSchema", () => {
  it.each(["title", "details"] as const)(
    "removes NUL characters from the %s",
    (field) => {
      const request = newWorkRequestSchema.parse({
        title: "Broken laptop",
        details: "Broken laptop",
        [field]: "Broken\u0000 laptop",
      });

      expect(request[field]).toBe("Broken laptop");
    },
  );
});
