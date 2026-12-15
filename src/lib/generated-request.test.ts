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
    expect(
      toRequestInput([
        answer("title", " New vendor "),
        answer("details", "Acme"),
        answer("priority", "high"),
        answer("Contact", "Ana"),
        answer("Signed", false),
        answer("Notes", " "),
      ]),
    ).toEqual({
      title: "New vendor",
      details: "Acme\nContact: Ana\nSigned: No",
      team: undefined,
      priority: "high",
    });
  });

  it("doesn't take extra answers for the details", () => {
    const answers = [answer("details", " "), answer("Contact", "Ana")];
    expect(toRequestInput(answers).details).toBeUndefined();
  });
});

describe("fileRequest", () => {
  const valid = [
    answer("title", "New vendor"),
    answer("details", "Acme"),
    answer("team", "finance"),
  ];

  it("posts the request as coming from /dashboards", async () => {
    fetchMock.mockResolvedValue(Response.json(created, { status: 201 }));

    const result = await fileRequest(valid);

    expect(result).toEqual({ ok: true, request: created });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/requests");
    expect(sentBody(fetchMock)).toEqual({
      title: "New vendor",
      details: "Acme",
      team: "finance",
      priority: "normal",
      channel: "dashboards",
    });
  });

  it.each([
    ["isn't JSON", () => new Response("", { status: 201 })],
    ["has another shape", () => Response.json({}, { status: 201 })],
  ])("counts a request as created when the reply %s", async (_case, reply) => {
    fetchMock.mockResolvedValue(reply());
    expect(await fileRequest(valid)).toEqual({ ok: true, request: null });
  });

  it("returns every error at once and posts nothing", async () => {
    const result = await fileRequest([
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
    const result = await fileRequest([
      ...valid,
      answer("notes", "x".repeat(10_000)),
    ]);

    expect(result).toMatchObject({
      errors: { fields: { details: [expect.stringContaining("10,000")] } },
    });
  });

  it("shows the API's message and its field errors", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ error: "Full" }, { status: 503 }),
    );
    expect(await fileRequest(valid)).toMatchObject({
      errors: { form: ["Full"] },
    });

    const issues = [{ path: "title", message: "Taken." }];
    fetchMock.mockResolvedValueOnce(
      Response.json({ error: "Invalid", issues }, { status: 422 }),
    );
    expect(await fileRequest(valid)).toMatchObject({
      errors: { fields: { title: ["Taken."] } },
    });
  });

  it.each([
    ["a lost connection", () => Promise.reject(new Error("down"))],
    ["a reply that isn't JSON", () => Promise.resolve(new Response("<html>"))],
  ])("shows a short message after %s", async (_case, reply) => {
    fetchMock.mockImplementation(reply);
    expect(await fileRequest(valid)).toMatchObject({
      errors: { form: ["The request wasn't created. Try again."] },
    });
  });
});
