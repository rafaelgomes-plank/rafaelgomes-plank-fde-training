import { describe, expect, it } from "vitest";

import { POST } from "@/app/api/echo/route";
import { EchoResponseSchema, ErrorResponseSchema } from "@/app/api/echo/types";

function postRequest(body: string) {
  return new Request("http://localhost/api/echo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

describe("POST /api/echo", () => {
  it("echoes the message back", async () => {
    const response = await POST(
      postRequest(JSON.stringify({ message: "  hello  " })),
    );

    expect(response.status).toBe(200);
    const data = EchoResponseSchema.parse(await response.json());
    expect(data.message).toBe("hello");
  });

  it("rejects input that fails the schema with 400", async () => {
    const response = await POST(postRequest(JSON.stringify({ message: "" })));

    expect(response.status).toBe(400);
    const data = ErrorResponseSchema.parse(await response.json());
    expect(data.issues?.[0]?.path).toBe("message");
  });

  it("rejects a body that is not JSON with 400", async () => {
    const response = await POST(postRequest("not json"));

    expect(response.status).toBe(400);
    ErrorResponseSchema.parse(await response.json());
  });
});
