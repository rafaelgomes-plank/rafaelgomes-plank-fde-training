// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Generator } from "@/components/generator";
import {
  dashboard,
  patchesOf,
  recordedReply,
  replyWith,
  sentBody,
  stubFetch,
} from "@/lib/generated-test-utils";

const OPERATIONS =
  "Show an operations dashboard with requests by status, team and priority";
const toPie = {
  op: "replace",
  path: "/elements/chart/type",
  value: "PieChart",
};

const box = () =>
  screen.getByRole<HTMLTextAreaElement>("textbox", {
    name: /^Describe/,
  });
const button = (name: string | RegExp) =>
  screen.getByRole<HTMLButtonElement>("button", { name });
const title = () => screen.getByLabelText<HTMLInputElement>(/^Request title/);

let fetchMock: ReturnType<typeof stubFetch>;

beforeEach(() => {
  fetchMock = stubFetch();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function showDashboard() {
  fetchMock.mockResolvedValueOnce(replyWith(...patchesOf(dashboard)));
  const view = render(<Generator />);
  await userEvent.click(button(/^Dashboard/));
  await screen.findByRole("button", { name: "Update page" });
  return view;
}

async function change(prompt: string) {
  await userEvent.type(box(), prompt);
  await userEvent.click(button("Update page"));
}

describe("Generator", () => {
  it("builds an example piece by piece, with the source line under it", async () => {
    const reply = recordedReply();
    fetchMock.mockResolvedValue(reply.response);
    render(<Generator />);
    expect(screen.getByText(/vendor onboarding request/)).toBeTruthy();

    await userEvent.click(button(/^Dashboard/));
    expect(sentBody(fetchMock)).toMatchObject({
      prompt: OPERATIONS,
      currentSpec: { root: "", elements: {} },
    });
    expect(box().value).toBe(OPERATIONS);
    expect(box().disabled).toBe(true);
    expect(button("Generating…").disabled).toBe(true);
    expect(screen.queryByText("Try an example")).toBeNull();

    const patches = patchesOf(dashboard);
    await act(async () => reply.write(...patches.slice(0, 3)));
    await screen.findByText("Preparing chart…");
    expect(screen.getByText("Source: WorkBot requests")).toBeTruthy();
    expect(screen.queryByText("Vendor onboarding")).toBeNull();

    await act(async () => reply.write(...patches.slice(3)));
    await screen.findByText("Vendor onboarding");
    expect(title().matches(":disabled")).toBe(true);

    await act(async () => reply.end());
    await screen.findByRole("button", { name: "Update page" });
    expect(title().matches(":disabled")).toBe(false);
    expect(box().value).toBe("");
    expect(document.activeElement).toBe(box());
  });

  it("changes the chart, keeps the typed text and never sends it", async () => {
    const { container } = await showDashboard();
    await userEvent.type(title(), "Acme Corp");
    expect(container.querySelector("[data-bar]")).not.toBeNull();

    fetchMock.mockResolvedValueOnce(replyWith(toPie));
    await change("make the chart a pie");

    await vi.waitFor(() =>
      expect(container.querySelector("[data-slice]")).not.toBeNull(),
    );
    expect(container.querySelector("[data-bar]")).toBeNull();
    expect(title().value).toBe("Acme Corp");
    expect(sentBody(fetchMock, 1).currentSpec).toEqual(dashboard);
    expect(JSON.stringify(sentBody(fetchMock, 1))).not.toContain("Acme Corp");
  });

  it('shows "No page came back" for a reply without a page, and tries again', async () => {
    const reply = recordedReply();
    reply.text("I can't build that.\n");
    reply.end();
    fetchMock.mockResolvedValueOnce(reply.response);
    render(<Generator />);
    await userEvent.type(box(), "Something else");
    await userEvent.click(button("Generate"));

    await screen.findByText("No page came back");
    expect(box().value).toBe("Something else");

    fetchMock.mockResolvedValueOnce(replyWith(...patchesOf(dashboard)));
    await userEvent.click(button("Try again"));
    await screen.findByText("Operations dashboard");
    expect(sentBody(fetchMock, 1).prompt).toBe("Something else");
    expect(screen.queryByText("No page came back")).toBeNull();
  });

  it("keeps the page and says so when nothing changed", async () => {
    await showDashboard();
    fetchMock.mockResolvedValueOnce(replyWith({ ...toPie, value: "BarChart" }));
    await change("Make it easier to read");

    await screen.findByText("Nothing changed. Try describing it another way.");
    expect(box().value).toBe("Make it easier to read");
    expect(screen.getByText("Operations dashboard")).toBeTruthy();
  });

  it("goes back to the page before a change that fails partway", async () => {
    const { container } = await showDashboard();
    await userEvent.type(title(), "Acme Corp");
    const reply = recordedReply();
    fetchMock.mockResolvedValueOnce(reply.response);
    await change("make the chart a pie");
    await act(async () =>
      reply.write(
        toPie,
        { op: "replace", path: "/elements/page/props/title", value: "Half" },
        { op: "replace", path: "/state/form/title", value: "Half typed" },
        { op: "add", path: "/state/teams/-", value: { label: "X", value: 1 } },
      ),
    );
    await screen.findByText("Half");

    await act(async () => reply.fail());
    await screen.findByText("WorkBot couldn't finish this page.");
    expect(screen.getByText("Operations dashboard")).toBeTruthy();
    expect(container.querySelectorAll("[data-bar]")).toHaveLength(2);
    expect(title().value).toBe("Acme Corp");

    fetchMock.mockResolvedValueOnce(replyWith(toPie));
    await userEvent.click(button("Try again"));
    await vi.waitFor(() =>
      expect(container.querySelector("[data-slice]")).not.toBeNull(),
    );
    expect(sentBody(fetchMock, 2).currentSpec).toEqual(dashboard);
  });

  it("shows a message without the cause when the call fails", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ error: "No ANTHROPIC_API_KEY" }, { status: 503 }),
    );
    render(<Generator />);
    await userEvent.type(box(), "A dashboard");
    await userEvent.click(button("Generate"));

    await screen.findByText("WorkBot couldn't finish this page.");
    expect(screen.queryByText(/ANTHROPIC/)).toBeNull();
    expect(button("Try again")).toBeTruthy();
  });

  it('clears the page with "New page"', async () => {
    await showDashboard();
    await userEvent.click(button("New page"));

    expect(screen.queryByText("Operations dashboard")).toBeNull();
    expect(screen.getByText("Try an example")).toBeTruthy();

    fetchMock.mockResolvedValueOnce(replyWith(...patchesOf(dashboard)));
    await userEvent.type(box(), "Again");
    await userEvent.click(button("Generate"));
    await screen.findByText("Operations dashboard");
    expect(sentBody(fetchMock, 1).currentSpec).toEqual({
      root: "",
      elements: {},
    });
  });
});
