import { expect, it } from "vitest";

import { customer } from "@/lib/customer";
import { customerPrompt, employeePrompt } from "@/lib/system-prompt";

const other = {
  ...customer,
  company: { name: "Harbor Dental", does: "runs dental clinics" },
  assistant: "Molar",
  teams: [
    { id: "frontdesk", handles: "appointments" },
    { id: "clinic", handles: "treatment" },
  ],
  defaultTeam: "frontdesk",
  incidentTeam: "clinic",
};

it.each([
  ["employees", employeePrompt, ["frontdesk", "clinic"]],
  ["customers", customerPrompt, ["frontdesk"]],
])("names only the given customer to its %s", (_, prompt, teams) => {
  const text = prompt(other);
  for (const own of ["Molar", "Harbor Dental", "runs dental clinics", ...teams])
    expect(text).toContain(own);
  expect(text).not.toMatch(
    /WorkBot|Fieldstone|sells products|operations|finance|support/i,
  );
});
