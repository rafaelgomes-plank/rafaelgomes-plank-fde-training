import { isRedirectError } from "next/dist/client/components/redirect-error";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { submitDocument } from "@/app/requests/new/actions";
import { fileFromUpload } from "@/lib/document-intake";
import { DOCUMENT_READ_FAILED } from "@/lib/document-limits";

import { withVisitor } from "@/lib/visitor-test-utils";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/document-intake", () => ({ fileFromUpload: vi.fn() }));

const requestId = crypto.randomUUID();

function withFile(value: File | string) {
  const data = new FormData();
  data.set("document", value);
  return data;
}

const pdf = () => new File(["%PDF"], "a.pdf", { type: "application/pdf" });

beforeEach(() => {
  withVisitor();
  vi.mocked(fileFromUpload).mockReset();
});

describe("submitDocument", () => {
  it("goes to the new request once it is filed", async () => {
    vi.mocked(fileFromUpload).mockResolvedValue({ requestId });

    const error = await submitDocument({}, withFile(pdf())).catch(
      (thrown: unknown) => thrown,
    );

    expect(isRedirectError(error)).toBe(true);
    expect((error as { digest: string }).digest).toContain(
      `;/requests/${requestId};`,
    );
  });

  it("gives back the sentence for a failure", async () => {
    vi.mocked(fileFromUpload).mockResolvedValue({
      problem: "The file is too large.",
    });

    expect(await submitDocument({}, withFile(pdf()))).toEqual({
      problem: "The file is too large.",
    });
  });

  it("refuses a form without a file", async () => {
    expect(await submitDocument({}, withFile("text"))).toEqual({
      problem: DOCUMENT_READ_FAILED,
    });
    expect(fileFromUpload).not.toHaveBeenCalled();
  });
});
