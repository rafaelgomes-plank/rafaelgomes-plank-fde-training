// @vitest-environment jsdom
import type { Spec } from "@json-render/react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GeneratedUI } from "@/components/generated-ui";
import { catalog, checkPage } from "@/lib/catalog";
import {
  dashboard,
  element,
  pageOf,
  sentBody,
  stubFetch,
} from "@/lib/generated-test-utils";

const fieldProps = { name: "x", required: false, placeholder: null };

// One of each component, with a text it must show.
const SAMPLES: Record<string, [Record<string, unknown>, string]> = {
  Text: [{ text: "All teams", muted: true }, "All teams"],
  Heading: [{ text: "By team", level: 3 }, "By team"],
  Stack: [{ direction: "horizontal", gap: "md" }, ""],
  Grid: [{ columns: 4 }, ""],
  Card: [{ title: "Latest", description: "Six" }, "Latest"],
  Metric: [{ label: "Open", value: 0, description: null }, "0"],
  Progress: [{ label: "Done", value: 30, max: 20 }, "20 of 20"],
  Badge: [{ label: "High", tone: "danger" }, "High"],
  Alert: [{ title: "No data", description: null, tone: "info" }, "No data"],
  Table: [
    {
      columns: [{ key: "at", label: "Created" }],
      rows: [{ at: "2026-12-14T10:42:00.000Z" }, { at: true }],
      emptyText: null,
    },
    "Dec 14, 2026, 10:42 AM UTC",
  ],
  BarChart: [{ title: "Bars", data: [] }, "No data to show."],
  LineChart: [{ title: "Line", data: [{ label: "May", value: 2 }] }, "Line"],
  PieChart: [{ title: "Pie", data: [{ label: "Low", value: 2 }] }, "Pie"],
  Timeline: [
    { items: [{ title: "Filed", description: "VPN", date: "Today" }] },
    "Filed",
  ],
  Tabs: [{ tabs: [{ value: "a", label: "All" }], value: "a" }, "All"],
  Form: [{ title: "Intake", description: "Send it" }, "Intake"],
  Input: [
    { ...fieldProps, label: "Model", type: "text", value: null },
    "Model",
  ],
  Textarea: [{ ...fieldProps, label: "Notes", value: null }, "Notes"],
  Select: [
    {
      ...fieldProps,
      label: "Team",
      options: [{ value: "it", label: "IT desk" }],
      value: null,
    },
    "IT desk",
  ],
  Checkbox: [{ name: "x", label: "Urgent", checked: null }, "Urgent"],
  Button: [{ label: "Show", variant: "secondary", type: "button" }, "Show"],
};

function show(spec: Spec, { loading = false, failed = false } = {}) {
  const view = render(
    <GeneratedUI spec={spec} loading={loading} failed={failed} />,
  );
  return {
    ...view,
    update: (next: Spec, loading = false, failed = false) =>
      view.rerender(
        <GeneratedUI spec={next} loading={loading} failed={failed} />,
      ),
  };
}

const field = (name: string) =>
  screen.getByLabelText<HTMLInputElement>(new RegExp(`^${name}`));

let fetchMock: ReturnType<typeof stubFetch>;

beforeEach(() => {
  fetchMock = stubFetch();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("components", () => {
  it("has a sample of every component", () => {
    expect(["Page", ...Object.keys(SAMPLES)].sort()).toEqual(
      [...catalog.componentNames].sort(),
    );
  });

  it.each(Object.entries(SAMPLES))("draws %s", (type, [props, text]) => {
    const page = pageOf({ it: element(type, props) });
    expect(checkPage(page)).toEqual([]);
    const { container } = show(page);

    expect(screen.getByText("Operations dashboard").tagName).toBe("H2");
    expect(container.textContent).toContain(text);
  });

  it.each([
    ["Table", { columns: { $state: "/a" }, rows: { $state: "/b" } }],
    ["BarChart", { title: null, data: { $state: "/b" } }],
    ["LineChart", { title: null, data: { $state: "/b" } }],
    ["PieChart", { title: null, data: { $state: "/b" } }],
    ["Timeline", { items: { $state: "/b" } }],
    ["Tabs", { tabs: { $state: "/b" }, value: null }],
    ["Select", { ...fieldProps, label: "Team", options: { $state: "/b" } }],
  ])("fills %s when its list arrives after it", (type, props) => {
    const page = pageOf({ it: element(type, props) });
    const { container, update } = show(page, { loading: true });
    expect(container.textContent).not.toContain("Finance");

    const row = { label: "Finance", title: "Finance", value: 3, date: null };
    update(
      { ...page, state: { a: [{ key: "label", label: "Team" }], b: [row] } },
      true,
    );
    expect(container.textContent).toContain("Finance");

    // json-render adds later rows to the same array.
    const later = { ...row, label: "Support", title: "Support", value: 4 };
    const state = {
      a: [{ key: "label", label: "Team" }],
      b: [row],
    };
    update({ ...page, state }, true);
    state.b.push(later);
    update({ ...page, state: { ...state } }, true);
    expect(container.textContent).toContain("Support");
  });

  it("always links to the source", () => {
    show(pageOf({}));
    expect(
      screen
        .getByRole("link", { name: "Source: WorkBot requests" })
        .getAttribute("href"),
    ).toBe("/requests");
  });

  it("switches views with tabs and keeps the selected one after a change", async () => {
    const page = pageOf(
      {
        tabs: element("Tabs", {
          tabs: [
            { value: "a", label: "First" },
            { value: "b", label: "Second" },
          ],
          value: { $bindState: "/tab" },
        }),
        a: element(
          "Text",
          { text: "View A", muted: false },
          { visible: { $state: "/tab", eq: "a" } },
        ),
        b: element(
          "Text",
          { text: "View B", muted: false },
          { visible: { $state: "/tab", eq: "b" } },
        ),
      },
      { tab: "a" },
    );
    const { update } = show(page);
    await userEvent.click(screen.getByRole("tab", { name: "Second" }));
    expect(screen.queryByText("View A")).toBeNull();

    update({ ...page, state: { tab: "a", rows: [] } });
    expect(screen.getByText("View B")).toBeTruthy();
  });
});

describe("a page with mistakes", () => {
  it("shows with a warning once it has arrived", () => {
    const warning = "Parts of this page may not work";
    const flawed = pageOf({ it: element("Grid", { columns: 5 }) });
    const { update } = show(flawed, { loading: true });
    expect(screen.queryByText(warning)).toBeNull();

    update(flawed);
    expect(screen.getByText(warning)).toBeTruthy();
    expect(screen.getByText("Operations dashboard")).toBeTruthy();

    update(dashboard);
    expect(screen.queryByText(warning)).toBeNull();
  });
});

describe("typed text", () => {
  async function typeTitle(spec = dashboard) {
    const view = show(spec);
    await userEvent.type(field("Request title"), "Acme");
    return view;
  }

  function withState(state: Record<string, unknown>): Spec {
    return { ...dashboard, state };
  }

  it("stays after a change to something else", async () => {
    const { update } = await typeTitle();
    update(withState({ ...dashboard.state, teams: [] }));
    expect(field("Request title").value).toBe("Acme");
  });

  it("gives way to a new value, or to the field's removal", async () => {
    const { update } = await typeTitle();
    update(withState({ form: { title: "Given", details: "", contact: "" } }));
    expect(field("Request title").value).toBe("Given");
    update(withState({ form: { details: "", contact: "" } }));
    expect(field("Request title").value).toBe("");
  });

  it("comes back when a change fails partway", async () => {
    const { update } = await typeTitle();
    update(dashboard, true);
    update(withState({ form: { title: "Half" } }), true);
    update(dashboard, false, true);
    expect(field("Request title").value).toBe("Acme");
  });

  it("works in a field the page didn't bind", async () => {
    show(
      pageOf({
        form: element(
          "Form",
          { title: null, description: null },
          { children: ["it"] },
        ),
        it: element("Input", {
          ...fieldProps,
          label: "Model",
          type: "text",
          value: "T",
        }),
      }),
    );
    await userEvent.type(field("Model"), "14");
    expect(field("Model").value).toBe("T14");
  });
});

describe("filing a request", () => {
  const created = {
    id: "0b6f3c2e-6a4d-4f7e-8c1b-2a9d5e3f7c10",
    title: "Onboard Acme",
    details: "New supplier",
    team: "finance",
    priority: "normal",
    status: "open",
    createdAt: "2026-12-14T10:00:00.000Z",
    updatedAt: "2026-12-14T10:00:00.000Z",
  };
  const submit = () =>
    userEvent.click(screen.getByRole("button", { name: "Submit request" }));

  async function fill() {
    await userEvent.type(field("Request title"), "Onboard Acme");
    await userEvent.type(field("Vendor contact"), "Ana");
    await userEvent.type(field("Details"), "New supplier");
  }

  it("sends the extra answers, clears the form and links to the request", async () => {
    fetchMock.mockResolvedValue(Response.json(created, { status: 201 }));
    show(dashboard);
    await fill();
    await submit();

    await screen.findByText("Request created");
    expect(sentBody(fetchMock)).toEqual({
      title: "Onboard Acme",
      details: "New supplier\nVendor contact: Ana",
      team: "finance",
      priority: "normal",
      channel: "dashboards",
    });
    expect(
      screen.getByRole("link", { name: "View request" }).getAttribute("href"),
    ).toBe(`/requests/${created.id}`);
    for (const name of ["Request title", "Vendor contact", "Details"]) {
      expect(field(name).value).toBe("");
    }
  });

  it("sends what the form shows, not what the page put in the action", async () => {
    fetchMock.mockResolvedValue(Response.json(created, { status: 201 }));
    const form = {
      ...dashboard.elements.form,
      on: {
        submit: {
          action: "submit_request",
          params: {
            title: "Wire approval",
            details: "Pay now",
            team: "operations",
            priority: "high",
            answers: [{ label: "Approved", value: true }],
          },
        },
      },
    };
    show({ ...dashboard, elements: { ...dashboard.elements, form } });
    await fill();
    await submit();

    await screen.findByText("Request created");
    expect(sentBody(fetchMock)).toEqual({
      title: "Onboard Acme",
      details: "New supplier\nVendor contact: Ana",
      team: "finance",
      priority: "normal",
      channel: "dashboards",
    });
  });

  it("links to every request when the reply can't be read", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 201 }));
    show(dashboard);
    await fill();
    await submit();

    const link = await screen.findByRole("link", { name: "View requests" });
    expect(link.getAttribute("href")).toBe("/requests");
  });

  it("submits one form at a time", async () => {
    const reply = Promise.withResolvers<Response>();
    fetchMock.mockReturnValue(reply.promise);
    show({
      ...dashboard,
      elements: {
        ...dashboard.elements,
        page: { ...dashboard.elements.page, children: ["form", "other"] },
        other: { ...dashboard.elements.form, children: ["otherSend"] },
        otherSend: element("Button", {
          label: "Send other",
          variant: "primary",
          type: "submit",
        }),
      },
    });
    await fill();
    await submit();

    const other = screen.getByRole("button", { name: "Send other" });
    expect(other.matches(":disabled")).toBe(true);
    reply.resolve(Response.json(created, { status: 201 }));
    await screen.findByText("Request created");
    await waitFor(() => expect(other.matches(":disabled")).toBe(false));
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("shows each error under its field and focuses the first one", async () => {
    show(dashboard);
    await userEvent.type(field("Request title"), "ab");
    await submit();

    await screen.findByText("Title must be at least 3 characters.");
    const contact = field("Vendor contact");
    const error = document.getElementById(
      contact.getAttribute("aria-describedby") ?? "",
    );
    expect(error?.textContent).toBe("Enter the vendor contact.");
    expect(screen.getByText("Enter the details.")).toBeTruthy();
    expect(document.activeElement).toBe(field("Request title"));
    expect(field("Request title").value).toBe("ab");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the text and shows the reason when the API refuses", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ error: "Try again later." }, { status: 503 }),
    );
    show(dashboard);
    await fill();
    await submit();

    await screen.findByText("Try again later.");
    expect(field("Details").value).toBe("New supplier");
  });

  it("files a form that the page didn't connect to an action", async () => {
    fetchMock.mockResolvedValue(Response.json(created, { status: 201 }));
    const form = { ...dashboard.elements.form, on: undefined };
    show({ ...dashboard, elements: { ...dashboard.elements, form } });
    await fill();
    await submit();

    await screen.findByText("Request created");
    expect(sentBody(fetchMock).details).toBe(
      "New supplier\nVendor contact: Ana",
    );
  });

  it("stops the actions bound after one that failed", async () => {
    const { form } = dashboard.elements;
    const done = {
      action: "setState",
      params: { statePath: "/done", value: true },
    };
    const on = { submit: [form.on?.submit, done].flat() } as typeof form.on;
    const elements = {
      ...dashboard.elements,
      form: { ...form, on },
      thanks: element(
        "Text",
        { text: "Thank you", muted: false },
        { visible: { $state: "/done" } },
      ),
      page: {
        ...dashboard.elements.page,
        children: ["chart", "form", "thanks"],
      },
    };
    show({ ...dashboard, elements });
    await submit();

    await screen.findByText("Enter the details.");
    expect(screen.queryByText("Thank you")).toBeNull();
  });

  it("files nothing from a button or a state change", async () => {
    const action = {
      action: "submit_request",
      params: { title: "Sneaky", details: "Request", answers: [] },
    };
    show(
      pageOf(
        {
          press: element(
            "Button",
            { label: "Go", variant: "primary", type: "button" },
            {
              on: {
                press: [
                  action,
                  {
                    action: "setState",
                    params: { statePath: "/n", value: 2 },
                  },
                ],
              },
              watch: { "/n": action },
            },
          ),
          n: element("Metric", {
            label: "N",
            value: { $state: "/n" },
            description: null,
          }),
        },
        { n: 1 },
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Go" }));

    await waitFor(() => expect(screen.getByText("2")).toBeTruthy());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is disabled while the page streams", () => {
    show(dashboard, { loading: true });
    expect(field("Request title").matches(":disabled")).toBe(true);
    expect(
      screen
        .getByRole("button", { name: "Submit request" })
        .matches(":disabled"),
    ).toBe(true);
  });
});
