import { describe, expect, it } from "vitest";
import type { z } from "zod";

import { catalog, checkPage, TONES } from "@/lib/catalog";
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
    ["a negative Progress", "Progress", { label: "Done", value: -1, max: 20 }],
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

describe("checkPage", () => {
  const page = (children: string[]) => ({
    type: "Page",
    props: { title: "Requests", description: null },
    children,
  });
  const stack = (children: string[]) => ({
    type: "Stack",
    props: { direction: "vertical", gap: "md" },
    children,
  });
  const form = (children: string[]) => ({
    type: "Form",
    props: { title: null, description: null },
    children,
  });
  const checkbox = (name: unknown) => ({
    type: "Checkbox",
    props: { name, label: "Urgent", checked: null },
    children: [],
  });
  const text = (children: string[] = []) => ({
    type: "Text",
    props: { text: "Hello", muted: false },
    children,
  });

  it("finds nothing wrong with a valid page", () => {
    const elements = {
      page: page(["first", "second"]),
      first: form(["group"]),
      group: stack(["a", "b"]),
      a: checkbox("urgent"),
      b: checkbox("remote"),
      // Another form can use the same name.
      second: form(["c"]),
      c: checkbox("urgent"),
    };
    expect(checkPage({ root: "page", elements })).toEqual([]);
  });

  it("names the invalid prop of an element", () => {
    const issues = checkPage(pageWith("Grid", { columns: 5 }));
    expect(issues.map(({ path }) => path)).toEqual([
      "elements.child.props.columns",
    ]);
  });

  it.each([null, "page", {}])("rejects %j, which isn't a page", (value) => {
    expect(checkPage(value)).not.toEqual([]);
  });

  it.each([
    ["no elements", "page", {}, "root", /not found/],
    ["an empty root", "", { page: page([]) }, "root", /no root/],
    ["an unknown root", "zz", { page: page([]) }, "root", /not found/],
    [
      "a missing child",
      "page",
      { page: page(["gone"]) },
      "elements.page",
      /does not exist/,
    ],
    [
      "a root that isn't a Page",
      "main",
      { main: stack([]) },
      "elements.main",
      /root must be a Page/,
    ],
    [
      "a second Page",
      "page",
      { page: page(["inner"]), inner: page([]) },
      "elements.inner",
      /Only the root/,
    ],
    [
      "a component that can't hold children",
      "page",
      { page: page(["a"]), a: text(["b"]), b: text() },
      "elements.a",
      /Text can't have children/,
    ],
    [
      "two fields with one name in a form",
      "page",
      {
        page: page(["form"]),
        form: form(["group", "b"]),
        group: stack(["a"]),
        a: checkbox("urgent"),
        b: checkbox("urgent"),
      },
      "elements.form",
      /Two fields are named "urgent"/,
    ],
    [
      "an unknown root named like an Object property",
      "constructor",
      { a: text() },
      "root",
      /not found/,
    ],
    [
      "a field name read from the state",
      "page",
      {
        page: page(["form"]),
        form: form(["a"]),
        a: checkbox({ $state: "/x" }),
      },
      "elements.a",
      /name must be plain text/,
    ],
    [
      "a Form inside another Form",
      "page",
      {
        page: page(["form"]),
        form: form(["group"]),
        group: stack(["inner"]),
        inner: form([]),
      },
      "elements.form",
      /can't contain another Form/,
    ],
    [
      "a field shared by two Forms",
      "page",
      {
        page: page(["first", "second"]),
        first: form(["a"]),
        second: form(["a"]),
        a: checkbox("urgent"),
      },
      "elements.a",
      /can't belong to two Forms/,
    ],
  ])("rejects %s", (_case, root, elements, path, message) => {
    expect(checkPage({ root, elements })).toContainEqual({
      path,
      message: expect.stringMatching(message),
    });
  });

  it.each(["constructor", "toString", "__proto__"])(
    "rejects a missing child named %s",
    (name) => {
      const issues = checkPage({
        root: "page",
        elements: { page: page([name]) },
      });
      expect(issues).toEqual([
        {
          path: "elements.page",
          message: expect.stringMatching(/does not exist/),
        },
      ]);
    },
  );

  it("rejects elements that contain each other", () => {
    const elements = { page: page(["a"]), a: stack(["b"]), b: stack(["a"]) };
    expect(checkPage({ root: "page", elements })).toEqual([
      { path: "elements.a", message: "It contains itself." },
      { path: "elements.b", message: "It contains itself." },
    ]);
  });

  it("doesn't call two names read from the state repeated", () => {
    const elements = {
      page: page(["form"]),
      form: form(["a", "b"]),
      a: checkbox({ $state: "/x" }),
      b: checkbox({ $state: "/y" }),
    };
    expect(checkPage({ root: "page", elements })).toEqual([
      { path: "elements.a", message: "A field's name must be plain text." },
      { path: "elements.b", message: "A field's name must be plain text." },
    ]);
  });
});
