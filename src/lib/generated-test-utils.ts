// Test helpers: recorded replies of POST /api/generate, one patch per line.
import type { Spec } from "@json-render/react";
import { vi } from "vitest";

type Patch = { op: string; path: string; value?: unknown };
type Element = Spec["elements"][string];

export function element(
  type: string,
  props: Record<string, unknown>,
  rest: Partial<Element> = {},
): Element {
  return { type, props, children: [], ...rest };
}

export function pageOf(
  elements: Record<string, Element>,
  state?: Record<string, unknown>,
): Spec {
  const inner = new Set(
    Object.values(elements).flatMap(({ children = [] }) => children),
  );
  const children = Object.keys(elements).filter((key) => !inner.has(key));
  return {
    root: "page",
    elements: {
      page: element(
        "Page",
        { title: "Operations dashboard", description: null },
        { children },
      ),
      ...elements,
    },
    ...(state && { state }),
  };
}

export function patchesOf({ root, elements, state }: Spec): Patch[] {
  return [
    { op: "add", path: "/root", value: root },
    ...Object.entries(elements).map(([key, value]) => ({
      op: "add",
      path: `/elements/${key}`,
      value,
    })),
    ...Object.entries(state ?? {}).map(([key, value]) => ({
      op: "add",
      path: `/state/${key}`,
      value,
    })),
  ];
}

const VENDOR_FIELDS = { title: "", details: "", contact: "", team: "finance" };

const field = (name: string, label: string, required: boolean) => ({
  name,
  label,
  required,
  placeholder: null,
  value: { $bindState: `/form/${name}` },
});

// A bar chart and a form with a field that requests don't have.
export const dashboard = pageOf(
  {
    chart: element("BarChart", {
      title: "Requests by team",
      data: { $state: "/teams" },
    }),
    form: element(
      "Form",
      { title: "Vendor onboarding", description: null },
      {
        children: ["title", "team", "contact", "details", "send"],
        on: {
          submit: {
            action: "submit_request",
            params: {
              title: { $state: "/form/title" },
              details: { $state: "/form/details" },
              team: { $state: "/form/team" },
              priority: null,
              answers: [
                {
                  label: "Vendor contact",
                  value: { $state: "/form/contact" },
                },
              ],
            },
          },
        },
      },
    ),
    title: element("Input", {
      ...field("title", "Request title", true),
      type: "text",
    }),
    team: element("Select", {
      ...field("team", "Team", false),
      options: [{ value: "finance", label: "Finance team" }],
    }),
    contact: element("Input", {
      ...field("contact", "Vendor contact", true),
      type: "text",
    }),
    details: element("Textarea", field("details", "Details", true)),
    send: element("Button", {
      label: "Submit request",
      variant: "primary",
      type: "submit",
    }),
  },
  {
    form: VENDOR_FIELDS,
    teams: [
      { label: "Finance", value: 3 },
      { label: "Support", value: 5 },
    ],
  },
);

// A reply the test writes line by line.
export function recordedReply() {
  let controller: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(created) {
      controller = created;
    },
  });
  const encoder = new TextEncoder();
  return {
    response: new Response(body),
    write(...patches: Patch[]) {
      for (const patch of patches) {
        controller.enqueue(encoder.encode(`${JSON.stringify(patch)}\n`));
      }
    },
    text: (text: string) => controller.enqueue(encoder.encode(text)),
    end: () => controller.close(),
    fail: () => controller.error(new Error("connection lost")),
  };
}

export function replyWith(...patches: Patch[]): Response {
  const reply = recordedReply();
  reply.write(...patches);
  reply.end();
  return reply.response;
}

export function stubFetch() {
  const fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export function sentBody(
  fetchMock: ReturnType<typeof stubFetch>,
  call = 0,
): Record<string, unknown> {
  return JSON.parse(fetchMock.mock.calls[call][1]?.body as string);
}
