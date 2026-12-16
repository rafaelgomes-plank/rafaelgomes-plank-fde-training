import { z } from "zod";

// What `pnpm scrape` extracts. The descriptions tell the model what to look for.
export const Supplier = z
  .object({
    name: z.string().nullable().describe("The business's name"),
    hours: z
      .string()
      .nullable()
      .describe("Its opening hours, all of them in one text"),
    services: z
      .array(z.string())
      .nullable()
      .describe("What it sells or does, one entry for each service or product"),
    prices: z
      .array(z.string())
      .nullable()
      .describe(
        "Its prices, one entry for each, with what the price is for when the page says it",
      ),
    contact: z
      .string()
      .nullable()
      .describe("Its phone, email and address, all of them in one text"),
  })
  .describe("A business that sells services or products");

export type Supplier = z.infer<typeof Supplier>;
