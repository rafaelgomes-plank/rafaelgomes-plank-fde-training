// The file reaches the browser, so it never holds a secret.

import { z } from "zod";

import file from "@/../content/customer.json";
import { Email } from "@/lib/document-model";

const text = z.string().min(1);

export const customerSchema = z
  .object({
    company: z.object({ name: text, does: text }),
    assistant: text,
    teams: z.array(
      z.object({ id: z.string().regex(/^[a-z]+$/), handles: text }),
    ),
    // Gets requests without a team, and customers' questions.
    defaultTeam: z.string(),
    // Gets incidents and HR matters.
    incidentTeam: z.string(),
    filing: z.object({
      invoice: z.string(),
      letter: z.string(),
      job: z.string(),
      email: z.record(Email.shape.intent, z.string()),
    }),
    customerSections: z.array(z.string()),
  })
  .superRefine(({ teams, defaultTeam, incidentTeam, filing }, context) => {
    const ids = teams.map(({ id }) => id);
    if (new Set(ids).size < ids.length) {
      context.addIssue("Two teams have the same id.");
    }
    const { email, ...kinds } = filing;
    const named = [
      defaultTeam,
      incidentTeam,
      ...Object.values(kinds),
      ...Object.values(email),
    ];
    for (const team of new Set(named)) {
      if (!ids.includes(team)) context.addIssue(`There is no team "${team}".`);
    }
  });

export type Customer = z.infer<typeof customerSchema>;

export const customer = customerSchema.parse(file);

// Such as "operations, finance, or support".
export const TEAM_CHOICES = new Intl.ListFormat("en", {
  type: "disjunction",
}).format(customer.teams.map(({ id }) => id));
