import { describe, expect, it } from "vitest";

import file from "@/../content/customer.json";
import { customerSchema } from "@/lib/customer";

const errors = (changes: object) =>
  customerSchema
    .safeParse({ ...file, ...changes })
    .error?.issues.map(({ message }) => message);

describe("customerSchema", () => {
  it("accepts the real file", () => {
    expect(errors({})).toBeUndefined();
  });

  it("refuses a repeated team", () => {
    expect(errors({ teams: [...file.teams, file.teams[0]] })).toEqual([
      "Two teams have the same id.",
    ]);
  });

  it("refuses an id that isn't only lowercase letters", () => {
    const teams = [...file.teams, { id: "it-help", handles: "devices" }];
    expect(errors({ teams })).toEqual([
      expect.stringContaining("must match pattern"),
    ]);
  });

  it.each([
    ["defaultTeam", { defaultTeam: "legal" }],
    ["incidentTeam", { incidentTeam: "legal" }],
    ["a filing rule", { filing: { ...file.filing, invoice: "legal" } }],
    [
      "an email's filing rule",
      {
        filing: {
          ...file.filing,
          email: { ...file.filing.email, complaint: "legal" },
        },
      },
    ],
  ])("refuses an unknown team in %s", (_, changes) => {
    expect(errors(changes)).toEqual(['There is no team "legal".']);
  });
});
