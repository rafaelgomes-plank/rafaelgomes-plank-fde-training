import { describe, expect, it } from "vitest";

import { readLabels } from "@/lib/extract-eval";

describe("the extraction labels", () => {
  it("say the paid receipt states no due date or subtotal, and zero tax", async () => {
    const labels = await readLabels();

    expect(labels["receipt-paid.html"].expected).toMatchObject({
      dueDate: null,
      subtotal: null,
      tax: 0,
    });
  });

  it.each(["letter-rent.html", "letter-permit.html"])(
    "say %s has no form fields",
    async (document) => {
      const labels = await readLabels();

      expect(labels[document].expected).toHaveProperty("fields", null);
    },
  );

  it.each(["invoice-prose-eur.html", "invoice-bilingual.html"])(
    "give %s line items that add up to its subtotal",
    async (document) => {
      const { expected } = (await readLabels())[document];
      const lines = expected.lineItems as { amount: number }[] | undefined;

      expect(lines?.reduce((sum, { amount }) => sum + amount, 0)).toBe(
        expected.subtotal,
      );
    },
  );
});
