// No server code here, so Client Components may import it.

import { defineCatalog, validateSpec, type Spec } from "@json-render/core";
import { schema } from "@json-render/react/schema";
import { z } from "zod";

import { RequestPriority, RequestTeam } from "@/lib/request-model";
import {
  toRequestValidationIssues,
  type RequestValidationIssue,
} from "@/lib/validation";

export const TONES = [
  "neutral",
  "info",
  "success",
  "warning",
  "danger",
] as const;

const tone = z.enum(TONES);
const scalar = z.union([z.string(), z.number()]);
const option = z.object({ value: z.string(), label: z.string() });

const chartProps = z.object({
  title: z.string().nullable(),
  data: z.array(z.object({ label: z.string(), value: z.number() })),
});

const fieldProps = {
  name: z.string(),
  label: z.string(),
  required: z.boolean(),
};

const teams = Object.values(RequestTeam).join(", ");
const priorities = Object.values(RequestPriority).join(", ");

// json-render prints a nullable prop as `title?: string`, which reads as optional.
const pageSchema = {
  ...schema,
  defaultRules: [
    ...(schema.defaultRules ?? []),
    'EVERY PROP, ALWAYS: Send every prop listed for a component. A "?" after a prop name means it accepts null, not that you can leave it out. Use null where there is nothing. A missing prop fails validation.',
    "ONE PAGE: The root element is a Page, and no other element is, even though the example output nests one. Group the rest and repeat lists with Stack, Grid and Card.",
  ],
};

export const catalog = defineCatalog(pageSchema, {
  components: {
    // json-render builds the prompt's examples from the first two components.
    Page: {
      props: z.object({
        title: z.string(),
        description: z.string().nullable(),
      }),
      slots: ["default"],
      description:
        "The whole page, with its title. Use it once, as the root element.",
      example: { title: "Open requests", description: null },
    },
    Text: {
      props: z.object({ text: z.string(), muted: z.boolean() }),
      description:
        "A paragraph. Use it for explanations, and with muted true for secondary notes.",
      example: { text: "Requests by team", muted: false },
    },
    Heading: {
      props: z.object({
        text: z.string(),
        level: z.union([z.literal(2), z.literal(3)]),
      }),
      description:
        "A section title. Use level 2 for a section of the page and level 3 inside one. The Page already shows the page title.",
    },
    Stack: {
      props: z.object({
        direction: z.enum(["vertical", "horizontal"]),
        gap: z.enum(["sm", "md", "lg"]),
      }),
      slots: ["default"],
      description:
        "Children in one column or one row. Use it to group elements, and horizontal for short items such as badges or buttons.",
    },
    Grid: {
      props: z.object({
        columns: z.union([z.literal(2), z.literal(3), z.literal(4)]),
      }),
      slots: ["default"],
      description:
        "Children in 2 to 4 equal columns. Use it for a row of metrics or for charts side by side.",
    },
    Card: {
      props: z.object({
        title: z.string().nullable(),
        description: z.string().nullable(),
      }),
      slots: ["default"],
      description:
        "A bordered box. Use it to set apart one chart, table, form or group of related elements.",
    },
    Metric: {
      props: z.object({
        label: z.string(),
        value: scalar,
        description: z.string().nullable(),
      }),
      description:
        'One key figure with its label. Use it for a total or a count. The value is a number, or a text when it needs a unit, such as "$1,240".',
    },
    Progress: {
      props: z.object({
        label: z.string(),
        value: z.number().nonnegative(),
        max: z.number().positive(),
      }),
      description:
        "A bar that shows how much of a whole is done. Use it for a part of a known total, such as 8 of 20 requests done.",
    },
    Badge: {
      props: z.object({ label: z.string(), tone }),
      description:
        "A small colored label. Use it for a status, a priority or a category, in one or two words.",
    },
    Alert: {
      props: z.object({
        title: z.string(),
        description: z.string().nullable(),
        tone,
      }),
      description:
        "A highlighted message. Use it for something the reader must notice, or to say that data isn't available.",
    },
    Table: {
      props: z.object({
        columns: z.array(z.object({ key: z.string(), label: z.string() })),
        rows: z.array(
          z.record(
            z.string(),
            z.union([z.string(), z.number(), z.boolean()]).nullable(),
          ),
        ),
        emptyText: z.string().nullable(),
      }),
      description:
        "Rows and columns. Use it to list records with several fields. Each row holds one value per column key, and emptyText shows when there are no rows.",
    },
    BarChart: {
      props: chartProps,
      description:
        "Bars for one series. Use it to compare amounts between categories, such as requests by team.",
    },
    LineChart: {
      props: chartProps,
      description:
        "A line for one series. Use it for a change over time, with the points in date order.",
    },
    PieChart: {
      props: chartProps,
      description:
        "Slices of a whole. Use it for shares of a total with 5 categories or fewer, and BarChart for more.",
    },
    Timeline: {
      props: z.object({
        items: z.array(
          z.object({
            title: z.string(),
            description: z.string().nullable(),
            date: z.string().nullable(),
          }),
        ),
      }),
      description:
        "Events in order, with the date of each, or null when there is none. Use it for a history or a sequence of steps.",
    },
    Tabs: {
      props: z.object({
        tabs: z.array(option),
        value: z.string().nullable(),
      }),
      description:
        "A row of tabs that switches between views. Use it when the page has several views and the reader needs one at a time. Bind value with $bindState, set its first tab in the state, and give each view a visible condition on the same path.",
    },
    Form: {
      props: z.object({
        title: z.string().nullable(),
        description: z.string().nullable(),
      }),
      slots: ["default"],
      events: ["submit"],
      description:
        "A form that files a request. Use it when the user wants to ask for something. Put the fields and one submit Button inside it, and bind on.submit to submit_request.",
    },
    Input: {
      props: z.object({
        ...fieldProps,
        type: z.enum(["text", "email", "number", "date"]),
        placeholder: z.string().nullable(),
        value: z.string().nullable(),
      }),
      description:
        "A one-line field. Use it inside a Form for a short answer. Bind value with $bindState.",
    },
    Textarea: {
      props: z.object({
        ...fieldProps,
        placeholder: z.string().nullable(),
        value: z.string().nullable(),
      }),
      description:
        "A field with several lines. Use it inside a Form for a long answer, such as the details. Bind value with $bindState.",
    },
    Select: {
      props: z.object({
        ...fieldProps,
        options: z.array(option),
        placeholder: z.string().nullable(),
        value: z.string().nullable(),
      }),
      description:
        "A list to choose one option from. Use it inside a Form when the answers are known, such as the team. Bind value with $bindState.",
    },
    Checkbox: {
      props: z.object({
        name: z.string(),
        label: z.string(),
        checked: z.boolean().nullable(),
      }),
      description:
        "A box to tick. Use it inside a Form for a yes or no answer. Bind checked with $bindState.",
    },
    Button: {
      props: z.object({
        label: z.string(),
        variant: z.enum(["primary", "secondary", "destructive"]),
        type: z.enum(["submit", "button"]),
      }),
      events: ["press"],
      description:
        "A button. Use type submit once inside a Form, with no on.press, to send it. Use type button with on.press to change the state.",
    },
  },
  actions: {
    submit_request: {
      // Only for the model: a request is filed from the form's own fields, so it
      // never holds anything the user didn't see.
      params: z.object({
        title: z.string().nullable(),
        details: z.string().nullable(),
        team: z.string().nullable(),
        priority: z.string().nullable(),
        answers: z.array(
          z.object({
            label: z.string(),
            value: z.union([scalar, z.boolean()]).nullable(),
          }),
        ),
      }),
      description: `File the form's answers as a request. Use it only on a Form's submit event. Params: { title, details, team, priority, answers }. Read each one from the state the fields are bound to, such as { "$state": "/form/title" }, and use null for one the form doesn't ask for. title has 3 to 70 characters, and title and details are required, so every form asks for both. Name their fields title, details, team and priority. A value without a field is ignored, so a form for one team has a team Select with that team set in the state. team is one of: ${teams}. priority is one of: ${priorities}. answers holds every other field as [{ "label": "<field label>", "value": { "$state": "/form/<name>" } }], or [] when there is none.`,
    },
  },
});

type Elements = Spec["elements"];

const FIELD_TYPES = new Set(["Input", "Textarea", "Select", "Checkbox"]);

const CONTAINER_TYPES = new Set(
  Object.entries(catalog.data.components)
    .filter(([, component]) => "slots" in component)
    .map(([name]) => name),
);

function childKeys({ children = [], slots = {} }: Elements[string]): string[] {
  return [...children, ...Object.values(slots).flat()];
}

function descendants(elements: Elements, key: string): Set<string> {
  const found = new Set<string>();
  const pending = childKeys(elements[key]);
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (found.has(next)) continue;
    found.add(next);
    pending.push(...childKeys(elements[next]));
  }
  return found;
}

function duplicates(values: string[]): string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) repeated.add(value);
    seen.add(value);
  }
  return [...repeated];
}

function fieldKeys(elements: Elements, form: string): string[] {
  return [...descendants(elements, form)].filter((key) =>
    FIELD_TYPES.has(elements[key].type),
  );
}

function formIssues(elements: Elements, form: string): string[] {
  const names = fieldKeys(elements, form)
    .map((key) => elements[key].props.name)
    .filter((name) => typeof name === "string");
  const issues = duplicates(names).map(
    (name) => `Two fields are named "${name}".`,
  );
  const nested = [...descendants(elements, form)].some(
    (key) => key !== form && elements[key].type === "Form",
  );
  if (nested) issues.push("A Form can't contain another Form.");
  return issues;
}

function elementIssues({ root, elements }: Spec, key: string): string[] {
  const { type, props } = elements[key];
  const issues: string[] = [];
  if (key === root && type !== "Page") issues.push("The root must be a Page.");
  if (key !== root && type === "Page")
    issues.push("Only the root can be a Page.");
  if (childKeys(elements[key]).length > 0 && !CONTAINER_TYPES.has(type)) {
    issues.push(`${type} can't have children.`);
  }
  if (descendants(elements, key).has(key)) issues.push("It contains itself.");
  if (FIELD_TYPES.has(type) && typeof props.name !== "string") {
    issues.push("A field's name must be plain text.");
  }
  if (type !== "Form") return issues;
  return issues.concat(formIssues(elements, key));
}

function sharedFieldKeys(elements: Elements): string[] {
  const forms = Object.keys(elements).filter(
    (key) => elements[key].type === "Form",
  );
  return duplicates(forms.flatMap((form) => fieldKeys(elements, form)));
}

// catalog.validate() checks each element; this also checks how they fit together.
export function checkPage(page: unknown): RequestValidationIssue[] {
  const result = catalog.validate(page);
  if (!result.success) {
    return toRequestValidationIssues(result.error ?? { issues: [] });
  }
  // Without a prototype, a key such as "constructor" isn't found by accident.
  const elements: Elements = Object.assign(
    Object.create(null),
    result.data?.elements,
  );
  const spec = { ...result.data, elements } as Spec;
  const structure = validateSpec(spec).issues;
  if (structure.length > 0) {
    return structure.map(({ elementKey, message }) => ({
      path: elementKey ? `elements.${elementKey}` : "root",
      message,
    }));
  }
  const issues = Object.keys(elements).flatMap((key) =>
    elementIssues(spec, key).map((message) => ({
      path: `elements.${key}`,
      message,
    })),
  );
  const shared = sharedFieldKeys(elements).map((key) => ({
    path: `elements.${key}`,
    message: "A field can't belong to two Forms.",
  }));
  return issues.concat(shared);
}
