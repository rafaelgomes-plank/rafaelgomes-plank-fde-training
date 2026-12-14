import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  fileRequest,
  type FormAnswer,
  toRequestInput,
} from "@/lib/generated-request";
import { sentBody, stubFetch } from "@/lib/generated-test-utils";

const created = {
  id: "0b6f3c2e-6a4d-4f7e-8c1b-2a9d5e3f7c10",
  title: "New vendor",
  details: "Acme",
  team: "finance",
  priority: "normal",
  status: "open",
  createdAt: "2026-12-14T10:00:00.000Z",
  updatedAt: "2026-12-14T10:00:00.000Z",
};

function answer(name: string, value: string | boolean, error?: string) {
  return { name, label: name, value, error } satisfies FormAnswer;
}

let fetchMock: ReturnType<typeof stubFetch>;

beforeEach(() => {
  fetchMock = stubFetch();
});

afterEach(() => vi.unstubAllGlobals());

describe("toRequestInput", () => {
  it('adds the extra answers to the details as "Label: value" lines', () => {
    const params = {
      title: "New vendor",
      details: "Acme",
      team: "finance",
      priority: null,
      answers: [
        { label: "Contact", value: "Ana" },
        { label: "Seats", value: 0 },
        { label: "Signed", value: false },
        { label: "Notes", value: " " },
        { label: "Missing" },
      ],
    };

    expect(toRequestInput(params, [])).toEqual({
      title: "New vendor",
      details: "Acme\nContact: Ana\nSeats: 0\nSigned: No",
      team: "finance",
      priority: undefined,
    });
  });

  it("reads from the form what the params leave out", () => {
    const answers = [
      answer("title", "New vendor"),
      answer("priority", "high"),
      answer("Contact", "Ana"),
      answer("Seats", "4"),
    ];
    const params = { answers: [{ label: "Seats", value: 4 }] };

    expect(toRequestInput(params, answers)).toEqual({
      title: "New vendor",
      details: "Seats: 4\nContact: Ana",
      team: undefined,
      priority: "high",
    });
  });

  it("ignores params of the wrong type", () => {
    const params = { title: 3, answers: "none" };
    expect(toRequestInput(params, [answer("title", "Laptop")]).title).toBe(
      "Laptop",
    );
  });
});

describe("fileRequest", () => {
  const valid = { title: "New vendor", details: "Acme", team: "finance" };

  it("posts the request as coming from /dashboards", async () => {
    fetchMock.mockResolvedValue(Response.json(created, { status: 201 }));

    const result = await fileRequest(valid, []);

    expect(result).toEqual({ ok: true, request: created });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/requests");
    expect(sentBody(fetchMock)).toEqual({
      ...valid,
      priority: "normal",
      source: "dashboards",
    });
  });

  it("returns every error at once and posts nothing", async () => {
    const result = await fileRequest({ title: "ab" }, [
      answer("title", "ab"),
      answer("contact", "", "Enter the contact."),
    ]);

    expect(result).toEqual({
      ok: false,
      errors: {
        fields: {
          title: ["Title must be at least 3 characters."],
          contact: ["Enter the contact."],
        },
        form: ["Enter the details."],
      },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("counts the extra answers in the details limit", async () => {
    const result = await fileRequest(valid, [
      answer("details", "Acme"),
      answer("notes", "x".repeat(5000)),
    ]);

    expect(result).toMatchObject({
      errors: { fields: { details: [expect.stringContaining("5,000")] } },
    });
  });

  it("shows the API's message and its field errors", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ error: "Full" }, { status: 503 }),
    );
    expect(await fileRequest(valid, [])).toMatchObject({
      errors: { form: ["Full"] },
    });

    const issues = [{ path: "title", message: "Taken." }];
    fetchMock.mockResolvedValueOnce(
      Response.json({ error: "Invalid", issues }, { status: 422 }),
    );
    expect(
      await fileRequest(valid, [answer("title", "New vendor")]),
    ).toMatchObject({ errors: { fields: { title: ["Taken."] } } });
  });

  it.each([
    ["a lost connection", () => Promise.reject(new Error("down"))],
    ["a reply that isn't JSON", () => Promise.resolve(new Response("<html>"))],
  ])("shows a short message after %s", async (_case, reply) => {
    fetchMock.mockImplementation(reply);
    expect(await fileRequest(valid, [])).toMatchObject({
      errors: { form: ["The request wasn't created. Try again."] },
    });
  });
});
