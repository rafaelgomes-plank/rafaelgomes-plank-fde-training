import { describe, expect, it } from "vitest";
import type { z } from "zod";

import { catalog, TONES } from "@/lib/catalog";
import { REQUEST_PRIORITIES, REQUEST_TEAMS } from "@/lib/request-model";

const COMPONENTS = [
  ...["Page", "Stack", "Grid", "Card", "Heading", "Text"],
  ...["Metric", "Progress", "Badge", "Alert"],
  ...["Table", "BarChart", "LineChart", "PieChart", "Timeline", "Tabs"],
  ...["Form", "Input", "Textarea", "Select", "Checkbox", "Button"],
];

function pageWith(type: string, props: Record<string, unknown>) {
  return {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Requests", description: null },
        children: ["child"],
      },
      child: { type, props, children: [] },
    },
  };
}

function accepts(type: string, props: Record<string, unknown>) {
  return catalog.validate(pageWith(type, props)).success;
}

describe("catalog", () => {
  it("has the 22 components and one action", () => {
    expect([...catalog.componentNames].sort()).toEqual([...COMPONENTS].sort());
    expect(catalog.actionNames).toEqual(["submit_request"]);
  });

  it("says when to use every component", () => {
    for (const [name, { description }] of Object.entries(
      catalog.data.components,
    )) {
      expect(description, name).toMatch(/\bUse (it|type|level)\b/);
    }
  });

  it("never makes a prop optional", () => {
    for (const [name, { props }] of Object.entries(catalog.data.components)) {
      const shape = props.shape as Record<string, z.ZodType>;
      for (const [prop, type] of Object.entries(shape)) {
        expect(type.safeParse(undefined).success, `${name}.${prop}`).toBe(
          false,
        );
      }
    }
  });
});

describe("catalog.prompt", () => {
  const prompt = catalog.prompt();

  it.each(COMPONENTS)("lists %s", (name) => {
    expect(prompt).toContain(`\n- ${name}: {`);
  });

  it("describes submit_request with the request's teams and priorities", () => {
    const line = prompt
      .split("\n")
      .find((text) => text.startsWith("- submit_request:"));
    for (const word of ["answers", ...REQUEST_TEAMS, ...REQUEST_PRIORITIES]) {
      expect(line).toContain(word);
    }
  });

  it("tells the model to send every prop, and does so in its examples", () => {
    expect(prompt).toContain("EVERY PROP, ALWAYS");
    expect(prompt).toContain(
      '"type":"Page","props":{"title":"Open requests","description":null}',
    );
  });

  it("shows the allowed column counts and tones", () => {
    expect(prompt).toContain("columns: 2 | 3 | 4");
    expect(prompt).toContain(TONES.map((tone) => `"${tone}"`).join(" | "));
  });
});

describe("catalog.validate", () => {
  it.each(["$1,240", 17])("accepts %j as a Metric's value", (value) => {
    expect(
      accepts("Metric", { label: "Total", value, description: null }),
    ).toBe(true);
  });

  it.each([2, 3, 4])("accepts a Grid with %d columns", (columns) => {
    expect(accepts("Grid", { columns })).toBe(true);
  });

  it.each([
    ["a missing prop", "Metric", { label: "Total", value: 17 }],
    ["an unknown Badge tone", "Badge", { label: "Open", tone: "purple" }],
    [
      "an unknown Alert tone",
      "Alert",
      { title: "Late", description: null, tone: "purple" },
    ],
    ["a 5-column grid", "Grid", { columns: 5 }],
    ["a 1-column grid", "Grid", { columns: 1 }],
    [
      "a Progress with a max of 0",
      "Progress",
      { label: "Done", value: 0, max: 0 },
    ],
    ["an unknown component", "Carousel", {}],
  ])("rejects %s", (_case, type, props) => {
    expect(accepts(type, props)).toBe(false);
  });

  it("accepts props bound to the page's state", () => {
    const rows = { $state: "/requests" };
    const columns = [{ key: "title", label: "Title" }];
    expect(accepts("Table", { columns, rows, emptyText: null })).toBe(true);
  });

  it("still rejects a missing prop next to a bound one", () => {
    expect(accepts("Table", { columns: [], rows: { $state: "/r" } })).toBe(
      false,
    );
  });

  const form = (action: string) => ({
    root: "page",
    state: { form: { title: "", costCenter: "" } },
    elements: {
      page: {
        type: "Page",
        props: { title: "New request", description: null },
        children: ["form"],
      },
      form: {
        type: "Form",
        props: { title: null, description: null },
        on: {
          submit: {
            action,
            params: {
              title: { $state: "/form/title" },
              details: { $state: "/form/details" },
              team: null,
              priority: null,
              answers: [
                { label: "Cost center", value: { $state: "/form/costCenter" } },
              ],
            },
          },
        },
        children: ["title", "send"],
      },
      title: {
        type: "Input",
        props: {
          name: "title",
          label: "Title",
          required: true,
          type: "text",
          placeholder: null,
          value: { $bindState: "/form/title" },
        },
        children: [],
      },
      send: {
        type: "Button",
        props: { label: "Send", variant: "primary", type: "submit" },
        children: [],
      },
    },
  });

  it("accepts a form that submits a request and keeps its state", () => {
    const result = catalog.validate(form("submit_request"));
    expect(result.success).toBe(true);
    expect(result.data?.state).toEqual({ form: { title: "", costCenter: "" } });
  });

  it("rejects an unknown action", () => {
    expect(catalog.validate(form("delete_request")).success).toBe(false);
  });
});
