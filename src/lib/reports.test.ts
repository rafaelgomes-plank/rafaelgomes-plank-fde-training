import { beforeEach, describe, expect, it, vi } from "vitest";

import { query } from "@/lib/db";
import type { Finding } from "@/lib/investigate";
import {
  claimInvestigation,
  latestReport,
  releaseInvestigation,
  saveReport,
} from "@/lib/reports";
import { createRequest } from "@/lib/requests";
import { clearRequests } from "@/lib/test-db";

const finding: Finding = {
  text: "Support agents approve refunds up to 100.",
  source: {
    number: 1,
    title: "Refunds",
    location: "policies/refunds#refund-limits",
    web: false,
  },
};

async function newRequest() {
  const { id } = await createRequest({
    title: "Refund of $250",
    details: "Can I approve it alone?",
  });
  return id;
}

function save(id: string, report: string, findings = [finding]) {
  return saveReport(id, { report, findings, dollars: 0.0125 });
}

beforeEach(clearRequests);

describe("latestReport", () => {
  it("returns the latest of two reports, with its findings parsed", async () => {
    const id = await newRequest();
    await save(id, "First.", []);
    await save(id, "Second.");

    expect(await latestReport(id)).toEqual({
      id: expect.any(String),
      report: "Second.",
      findings: [finding],
      dollars: 0.0125,
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
    });
  });

  it("orders reports saved at the same moment by when they were added", async () => {
    const id = await newRequest();
    await save(id, "First.");
    await save(id, "Second.");
    await query("UPDATE reports SET created_at = now()");

    expect((await latestReport(id))?.report).toBe("Second.");
  });

  it("returns nothing for another request or an id that isn't one", async () => {
    await save(await newRequest(), "Elsewhere.");

    expect(await latestReport(await newRequest())).toBeUndefined();
    expect(await latestReport("not-a-uuid")).toBeUndefined();
  });
});

describe("a report that can't be read", () => {
  it("is logged and left out", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await newRequest();
    await save(id, "Odd.");
    await query(`UPDATE reports SET findings = '[{"text": 1}]'`);

    expect(await latestReport(id)).toBeUndefined();
    expect(logged).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(id));
    logged.mockRestore();
  });
});

describe("saveReport", () => {
  it("drops the characters Postgres refuses", async () => {
    const id = await newRequest();
    await save(id, "A\0B", [{ ...finding, text: "C\0D \ud800" }]);

    const report = await latestReport(id);
    expect(report?.report).toBe("AB");
    expect(report?.findings[0].text).toBe("CD \ufffd");
  });

  it("loses its reports with the request", async () => {
    await save(await newRequest(), "Gone.");
    await clearRequests();

    expect(await query("SELECT 1 FROM reports")).toEqual([]);
  });
});

describe("claimInvestigation", () => {
  it("gives a request to one of two runs that start together", async () => {
    const id = await newRequest();
    const runs = await Promise.all([
      claimInvestigation(id),
      claimInvestigation(id),
    ]);

    expect(runs.filter(Boolean)).toHaveLength(1);
    expect(await claimInvestigation(await newRequest())).toBeDefined();
  });

  it("gives it again once the run releases it", async () => {
    const id = await newRequest();
    const run = await claimInvestigation(id);
    await releaseInvestigation(id, run!);

    expect(await claimInvestigation(id)).toBeDefined();
  });

  it.each([
    ["4 minutes", false],
    ["5 minutes", true],
  ])("after %s, frees a run that died: %s", async (age, freed) => {
    const id = await newRequest();
    await claimInvestigation(id);
    await query(
      "UPDATE investigations SET started_at = now() - $1::text::interval",
      [age],
    );

    expect(Boolean(await claimInvestigation(id))).toBe(freed);
  });

  it("keeps a newer run's claim when the older one ends late", async () => {
    const id = await newRequest();
    const older = await claimInvestigation(id);
    await query(
      "UPDATE investigations SET started_at = now() - interval '6 minutes'",
    );
    await claimInvestigation(id);
    await releaseInvestigation(id, older!);

    expect(await claimInvestigation(id)).toBeUndefined();
  });
});
