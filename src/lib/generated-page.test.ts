import { createStateStore } from "@json-render/core";
import { describe, expect, it } from "vitest";

import {
  isEqual,
  isPage,
  resetPaths,
  restoreState,
  stateChanges,
} from "@/lib/generated-page";
import { element, pageOf } from "@/lib/generated-test-utils";

describe("isEqual", () => {
  it.each([
    [{ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }, true],
    [{ a: 1, b: 2 }, { b: 2, a: 1 }, true],
    [{ a: undefined }, { b: undefined }, false],
    [[1, 2], [1], false],
    [[], {}, false],
    [null, {}, false],
  ])("compares %j and %j", (a, b, equal) => {
    expect(isEqual(a, b)).toBe(equal);
  });
});

describe("isPage", () => {
  it("accepts a page whose other elements haven't arrived", () => {
    const page = pageOf({
      stack: element("Stack", {}, { children: ["gone"] }),
    });
    expect(isPage(page)).toBe(true);
  });

  it.each([
    ["nothing", null],
    ["an empty root", { root: "", elements: {} }],
    ["a root that isn't there", { root: "page", elements: {} }],
    [
      "elements that contain each other",
      {
        root: "a",
        elements: {
          a: element("Stack", {}, { children: ["b"] }),
          b: element("Stack", {}, { children: ["a"] }),
        },
      },
    ],
  ])("rejects %s", (_case, spec) => {
    expect(isPage(spec)).toBe(false);
  });
});

describe("stateChanges", () => {
  it("lists only the values that differ", () => {
    expect(
      stateChanges(
        { form: { title: "", details: "" }, tab: "all", rows: [1] },
        { form: { title: "Laptop", details: "" }, tab: "all", rows: [1, 2] },
      ),
    ).toEqual({ "/form/title": "Laptop", "/rows": [1, 2] });
  });

  it("drops removed values and escapes keys", () => {
    expect(
      stateChanges({ form: { "a/b": "x" }, old: {} }, { form: {} }),
    ).toEqual({ "/form/a~1b": undefined, "/old": undefined });
  });

  it("copies lists, since json-render changes them in place", () => {
    const rows = [1];
    const changes = stateChanges({}, { rows });
    rows.push(2);
    expect(changes).toEqual({ "/rows": [1] });
  });
});

describe("restoreState and resetPaths", () => {
  it("puts back the snapshot and drops newer keys", () => {
    const store = createStateStore({ form: { title: "typed" } });
    const snapshot = store.getSnapshot();
    store.update({ "/form/title": "", "/extra": 1 });

    restoreState(store, snapshot);

    expect(store.get("/form/title")).toBe("typed");
    expect(store.get("/extra")).toBeUndefined();
  });

  it("resets the given paths to the page's own values", () => {
    const store = createStateStore({ form: { title: "typed", team: "it" } });

    resetPaths(store, { form: { title: "" } }, ["/form/title", "/form/team"]);

    expect(store.getSnapshot()).toEqual({ form: { title: "" } });
  });
});
